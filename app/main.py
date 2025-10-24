from fastapi import FastAPI, Request, HTTPException, BackgroundTasks
from fastapi.responses import HTMLResponse, JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel
import os
from dotenv import load_dotenv

from .services.youtube_api import (
    resolve_channel_id,
    get_channel_core,
    get_uploads_playlist_id,
    list_upload_videos,
    get_videos_stats,
    search_channel,
    YOUTUBE_BASE,
)
from .services.channel_analytics import compute_channel_analytics
from .services.downloader import list_resolutions, download_video_to_temp
from .services.revenue_calculator import calculate_revenue, get_available_countries

load_dotenv()

app = FastAPI(title="Vidlytics")
app.mount("/static", StaticFiles(directory="app/static"), name="static")
templates = Jinja2Templates(directory="app/templates")

class AnalyzeQuery(BaseModel):
    channel_url: str
    max_videos: int | None = 150

@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    return templates.TemplateResponse("index.html", {"request": request})

# Platform pages
@app.get("/platform/youtube", response_class=HTMLResponse)
async def platform_youtube(request: Request):
    return templates.TemplateResponse("platform_youtube.html", {"request": request})

# New API - Search channel by name or URL
@app.get("/api/search-channel")
async def api_search_channel(query: str):
    api_key = os.getenv("YOUTUBE_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="YOUTUBE_API_KEY not configured")
    
    # Try to resolve as URL first
    channel_id = await resolve_channel_id(query)
    
    # If not a URL, search by name
    if not channel_id:
        channel_id = await search_channel(api_key, query)
    
    if not channel_id:
        raise HTTPException(status_code=404, detail="Channel not found")
    
    return JSONResponse({"channelId": channel_id})

# New API - Get detailed channel analytics
@app.get("/api/channel-details")
async def api_channel_details(channel_id: str, country: str = None):
    api_key = os.getenv("YOUTUBE_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="YOUTUBE_API_KEY not configured")
    
    core = await get_channel_core(api_key, channel_id)
    if not core:
        raise HTTPException(status_code=404, detail="Channel not found")
    
    # Calculate revenue
    view_count = int(core.get("statistics", {}).get("viewCount", 0) or 0)
    published_at = core.get("publishedAt")
    revenue_country = country or core.get("country")
    
    revenue = calculate_revenue(view_count, revenue_country, published_at)
    
    return JSONResponse({
        "channel": core,
        "revenue": revenue
    })

# New API - Get available countries for revenue calculation
@app.get("/api/countries")
async def api_countries():
    countries = get_available_countries()
    return JSONResponse({"countries": countries})

# New API - Get top 10 YouTubers for autocomplete
@app.get("/api/top-youtubers")
async def api_top_youtubers():
    # Top 10 most popular YouTubers (as of 2025)
    top_channels = [
        {"name": "MrBeast", "handle": "@MrBeast", "channelId": "UCX6OQ3DkcsbYNE6H8uQQuVA"},
        {"name": "T-Series", "handle": "@tseries", "channelId": "UCq-Fj5jknLsUf-MWSy4_brA"},
        {"name": "YouTube Movies", "handle": "@YouTubeMovies", "channelId": "UCczhp4wznQWonO7Pb8HQ2MQ"},
        {"name": "Cocomelon", "handle": "@Cocomelon", "channelId": "UCbCmjCuTUZos6Inko4u57UQ"},
        {"name": "SET India", "handle": "@SETIndia", "channelId": "UCpEhnqL0y41EpW2TvWAHD7Q"},
        {"name": "Kids Diana Show", "handle": "@KidsDianaShow", "channelId": "UCk8GzjMOrta8yxDcKfylJYw"},
        {"name": "PewDiePie", "handle": "@PewDiePie", "channelId": "UC-lHJZR3Gqxm24_Vd_AJ5Yw"},
        {"name": "Like Nastya", "handle": "@LikeNastya", "channelId": "UCJplp5SjeGSdVdwsfb9Q7lQ"},
        {"name": "Vlad and Niki", "handle": "@VladandNiki", "channelId": "UCvlE5gTbOvjiolFlEm-c_Ow"},
        {"name": "Zee Music Company", "handle": "@ZeeMusicCompany", "channelId": "UCFFbwnve3yF62-tVXkTyHqg"}
    ]
    return JSONResponse({"channels": top_channels})

# Module 1 - Channel Analytics
@app.get("/api/channel-analytics")
async def channel_analytics(channel_url: str, max_videos: int = 150):
    api_key = os.getenv("YOUTUBE_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="YOUTUBE_API_KEY not configured")

    channel_id = await resolve_channel_id(channel_url)
    if not channel_id:
        raise HTTPException(status_code=400, detail="Could not resolve channel ID from the provided URL")

    core = await get_channel_core(api_key, channel_id)
    if not core:
        raise HTTPException(status_code=404, detail="Channel not found or API error")

    uploads_id = await get_uploads_playlist_id(api_key, channel_id)
    videos_basic = await list_upload_videos(api_key, uploads_id, limit=max_videos)
    video_ids = [v["videoId"] for v in videos_basic]
    videos_full = await get_videos_stats(api_key, video_ids)

    analytics = compute_channel_analytics(core, videos_basic, videos_full)
    return JSONResponse(analytics)

# Module 2 - Video Downloader
@app.get("/api/video-formats")
async def video_formats(video_url: str):
    try:
        formats = await list_resolutions(video_url)
        return JSONResponse({"formats": formats})
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Could not fetch formats: {e}")

@app.get("/api/download-video")
async def download_video(video_url: str, height: int, background_tasks: BackgroundTasks = None):
    try:
        file_path, file_name, cleanup = await download_video_to_temp(video_url, height)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Download failed: {e}")

    if background_tasks is not None and cleanup is not None:
        background_tasks.add_task(cleanup)
    return FileResponse(path=file_path, filename=file_name, media_type="application/octet-stream")

# New helper API - Analytics by channel ID (public-only)
@app.get("/api/channel-analytics-by-id")
async def channel_analytics_by_id(channel_id: str, max_videos: int = 150):
    api_key = os.getenv("YOUTUBE_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="YOUTUBE_API_KEY not configured")

    core = await get_channel_core(api_key, channel_id)
    if not core:
        raise HTTPException(status_code=404, detail="Channel not found or API error")

    uploads_id = await get_uploads_playlist_id(api_key, channel_id)
    if not uploads_id:
        raise HTTPException(status_code=404, detail="Uploads playlist not found")

    videos_basic = await list_upload_videos(api_key, uploads_id, limit=max_videos)
    video_ids = [v["videoId"] for v in videos_basic]
    videos_full = await get_videos_stats(api_key, video_ids)
    analytics = compute_channel_analytics(core, videos_basic, videos_full)
    return JSONResponse(analytics)

# Platform API - Top YouTube creators (public metadata only)
@app.get("/api/platform/youtube/top")
async def api_platform_youtube_top(country: str = "GLOBAL", orderBy: str = "subscribers", type: str = "top", limit: int = 100, categories: str | None = None):
    api_key = os.getenv("YOUTUBE_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="YOUTUBE_API_KEY not configured")

    # Clamp limit
    limit = max(1, min(int(limit or 100), 500))

    # Seed queries to collect a broader set of channels
    seed_queries = [
        "a", "b", "c", "vlog", "music", "news", "tech", "gaming", "official", "live", "world", "tv"
    ]

    import asyncio
    import httpx

    channel_ids: set[str] = set()

    async def search_channels(q: str):
        params = {
            "part": "snippet",
            "q": q,
            "type": "channel",
            "maxResults": 50,
            "key": api_key,
        }
        async with httpx.AsyncClient(timeout=20.0) as client:
            r = await client.get(f"{YOUTUBE_BASE}/search", params=params)
            if r.status_code != 200:
                return []
            data = r.json()
            out = []
            for it in data.get("items", []):
                ch_id = it.get("snippet", {}).get("channelId")
                if ch_id and ch_id not in channel_ids:
                    channel_ids.add(ch_id)
                    out.append(ch_id)
            return out

    # Collect IDs
    tasks = [search_channels(q) for q in seed_queries]
    await asyncio.gather(*tasks)

    # If still not enough, add known top channels as fallback
    fallback = [
        "UCX6OQ3DkcsbYNE6H8uQQuVA","UCq-Fj5jknLsUf-MWSy4_brA","UCczhp4wznQWonO7Pb8HQ2MQ",
        "UCbCmjCuTUZos6Inko4u57UQ","UCpEhnqL0y41EpW2TvWAHD7Q","UCk8GzjMOrta8yxDcKfylJYw",
        "UC-lHJZR3Gqxm24_Vd_AJ5Yw","UCJplp5SjeGSdVdwsfb9Q7lQ","UCvlE5gTbOvjiolFlEm-c_Ow","UCFFbwnve3yF62-tVXkTyHqg"
    ]
    for fid in fallback:
        channel_ids.add(fid)

    # Fetch channel details in batches
    async def fetch_channels_details(ids: list[str]):
        params = {
            "part": "snippet,statistics,topicDetails",
            "id": ",".join(ids),
            "key": api_key,
        }
        async with httpx.AsyncClient(timeout=30.0) as client:
            r = await client.get(f"{YOUTUBE_BASE}/channels", params=params)
            if r.status_code != 200:
                return []
            return r.json().get("items", [])

    all_ids = list(channel_ids)
    details = []
    for i in range(0, len(all_ids), 50):
        chunk = all_ids[i:i+50]
        items = await fetch_channels_details(chunk)
        details.extend(items)
        if len(details) >= limit * 3:
            break

    # Build items
    def match_country(sn: dict) -> bool:
        if not country or country.upper() == "GLOBAL":
            return True
        return (sn.get("country") or "").upper() == country.upper()

    selected_cats = [c.strip().lower() for c in (categories or "").split(",") if c.strip()] if categories else []

    def match_categories(topic_details: dict) -> bool:
        if not selected_cats:
            return True
        cats = [str(u).lower() for u in topic_details.get("topicCategories", [])]
        # naive substring matching against wikipedia topic urls
        map_tokens = {
            "entertainment": "entertainment",
            "education": "education",
            "gaming": "video_game",
            "music": "music",
            "news": "news",
            "tech": "technology",
        }
        for sel in selected_cats:
            token = map_tokens.get(sel, sel)
            if any(token in c for c in cats):
                return True
        return False

    items = []
    for ch in details:
        sn = ch.get("snippet", {})
        if not match_country(sn):
            continue
        if not match_categories(ch.get("topicDetails", {})):
            continue
        st = ch.get("statistics", {})
        subs_hidden = st.get("hiddenSubscriberCount")
        subs = int(st.get("subscriberCount") or 0) if not subs_hidden else 0
        items.append({
            "channelId": ch.get("id"),
            "title": sn.get("title"),
            "country": sn.get("country"),
            "subscribers": subs,
            "videos": int(st.get("videoCount") or 0),
            "views": int(st.get("viewCount") or 0),
            "thumbnailUrl": (sn.get("thumbnails", {}).get("high", {}) or sn.get("thumbnails", {}).get("default", {})).get("url")
        })

    key_map = {"subscribers": "subscribers", "videos": "videos", "views": "views", "rank": "subscribers"}
    key = key_map.get((orderBy or "").lower(), "subscribers")
    reverse = ((type or "").lower() != "bottom")
    items.sort(key=lambda x: x.get(key, 0), reverse=reverse)
    items = items[:limit]

    return JSONResponse({"items": items})
