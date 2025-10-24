import re
import httpx
from typing import Optional, List, Dict

YOUTUBE_BASE = "https://www.googleapis.com/youtube/v3"
HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}

CHANNEL_ID_REGEX = re.compile(r"/channel/(UC[0-9A-Za-z_-]{21}[AQgw])")
HANDLE_REGEX = re.compile(r"youtube\.com/(@[A-Za-z0-9_.-]+)")

async def resolve_channel_id(url: str) -> Optional[str]:
    """
    Resolve a YouTube channel URL (channel/custom/@handle) to a channelId (UC...).
    Strategy:
    1) If URL contains /channel/UC..., extract directly.
    2) Otherwise fetch HTML and search for "channelId":"UC...".
    """
    m = CHANNEL_ID_REGEX.search(url)
    if m:
        return m.group(1)

    try:
        async with httpx.AsyncClient(headers=HEADERS, timeout=15.0, follow_redirects=True) as client:
            resp = await client.get(url)
            if resp.status_code >= 400:
                return None
            text = resp.text
            # Common pattern in initial data
            mm = re.search(r'"channelId"\s*:\s*"(UC[0-9A-Za-z_-]{21}[AQgw])"', text)
            if mm:
                return mm.group(1)
            # As a fallback, look for canonical channel URL
            mm2 = re.search(r'https://www\.youtube\.com/channel/(UC[0-9A-Za-z_-]{21}[AQgw])', text)
            if mm2:
                return mm2.group(1)
    except Exception:
        return None

    return None

async def search_channel(api_key: str, query: str) -> Optional[str]:
    """
    Search for a channel by name and return the first result's channel ID.
    """
    params = {
        "part": "snippet",
        "q": query,
        "type": "channel",
        "key": api_key,
        "maxResults": 1,
    }
    async with httpx.AsyncClient(timeout=20.0) as client:
        r = await client.get(f"{YOUTUBE_BASE}/search", params=params)
        if r.status_code != 200:
            return None
        data = r.json()
        items = data.get("items", [])
        if not items:
            return None
        return items[0]["snippet"].get("channelId")

async def get_channel_core(api_key: str, channel_id: str) -> Optional[Dict]:
    params = {
        "part": "snippet,statistics,contentDetails,status,brandingSettings,topicDetails",
        "id": channel_id,
        "key": api_key,
    }
    async with httpx.AsyncClient(timeout=20.0) as client:
        r = await client.get(f"{YOUTUBE_BASE}/channels", params=params)
        if r.status_code != 200:
            return None
        data = r.json()
        items = data.get("items", [])
        if not items:
            return None
        ch = items[0]
        snippet = ch.get("snippet", {})
        statistics = ch.get("statistics", {})
        content_details = ch.get("contentDetails", {})
        status = ch.get("status", {})
        branding = ch.get("brandingSettings", {})
        topics = ch.get("topicDetails", {})
        
        return {
            "id": channel_id,
            "title": snippet.get("title"),
            "description": snippet.get("description"),
            "customUrl": snippet.get("customUrl"),
            "publishedAt": snippet.get("publishedAt"),
            "country": snippet.get("country"),
            "thumbnails": snippet.get("thumbnails", {}),
            "statistics": {
                "subscriberCount": statistics.get("subscriberCount"),
                "videoCount": statistics.get("videoCount"),
                "viewCount": statistics.get("viewCount"),
                "hiddenSubscriberCount": statistics.get("hiddenSubscriberCount", False)
            },
            "contentDetails": {
                "relatedPlaylists": content_details.get("relatedPlaylists", {})
            },
            "status": {
                "privacyStatus": status.get("privacyStatus"),
                "isLinked": status.get("isLinked"),
                "longUploadsStatus": status.get("longUploadsStatus")
            },
            "brandingSettings": {
                "channel": branding.get("channel", {}),
                "image": branding.get("image", {}),
                "keywords": branding.get("channel", {}).get("keywords")
            },
            "topicDetails": {
                "topicCategories": topics.get("topicCategories", [])
            },
            "uploadsPlaylistId": content_details.get("relatedPlaylists", {}).get("uploads"),
        }

async def get_uploads_playlist_id(api_key: str, channel_id: str) -> Optional[str]:
    core = await get_channel_core(api_key, channel_id)
    return core.get("uploadsPlaylistId") if core else None

async def list_upload_videos(api_key: str, uploads_playlist_id: str, limit: int = 150) -> List[Dict]:
    results: List[Dict] = []
    page_token = None
    fetched = 0
    async with httpx.AsyncClient(timeout=30.0) as client:
        while True:
            params = {
                "part": "snippet,contentDetails",
                "playlistId": uploads_playlist_id,
                "key": api_key,
                "maxResults": 50,
            }
            if page_token:
                params["pageToken"] = page_token
            r = await client.get(f"{YOUTUBE_BASE}/playlistItems", params=params)
            if r.status_code != 200:
                break
            data = r.json()
            for it in data.get("items", []):
                vid = it.get("contentDetails", {}).get("videoId")
                sn = it.get("snippet", {})
                if vid:
                    results.append({
                        "videoId": vid,
                        "title": sn.get("title"),
                        "publishedAt": sn.get("publishedAt"),
                    })
                    fetched += 1
                    if fetched >= limit:
                        return results
            page_token = data.get("nextPageToken")
            if not page_token:
                break
    return results

async def get_videos_stats(api_key: str, video_ids: List[str]) -> Dict[str, Dict]:
    out: Dict[str, Dict] = {}
    if not video_ids:
        return out
    async with httpx.AsyncClient(timeout=30.0) as client:
        for i in range(0, len(video_ids), 50):
            chunk = video_ids[i:i+50]
            params = {
                "part": "snippet,statistics,contentDetails",
                "id": ",".join(chunk),
                "key": api_key,
                "maxResults": 50,
            }
            r = await client.get(f"{YOUTUBE_BASE}/videos", params=params)
            if r.status_code != 200:
                continue
            data = r.json()
            for it in data.get("items", []):
                vid = it.get("id")
                out[vid] = {
                    "snippet": it.get("snippet", {}),
                    "statistics": it.get("statistics", {}),
                    "contentDetails": it.get("contentDetails", {}),
                }
    return out
