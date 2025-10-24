from __future__ import annotations
from typing import Dict, List
from datetime import datetime
import math

# Utilities

def parse_iso8601_duration(duration: str) -> int:
    """Convert ISO 8601 duration (e.g., PT12M34S) to seconds."""
    if not duration:
        return 0
    hours = minutes = seconds = 0
    num = ''
    in_time = False
    for ch in duration:
        if ch.isdigit():
            num += ch
        elif ch == 'T':
            in_time = True
        else:
            if ch == 'H':
                hours = int(num or 0); num = ''
            elif ch == 'M':
                minutes = int(num or 0); num = ''
            elif ch == 'S':
                seconds = int(num or 0); num = ''
    return hours*3600 + minutes*60 + seconds


def month_key(dt_str: str) -> str:
    try:
        dt = datetime.fromisoformat(dt_str.replace('Z','+00:00'))
        return dt.strftime('%Y-%m')
    except Exception:
        return 'unknown'


def safe_int(x, default=0):
    try:
        return int(x)
    except Exception:
        return default


def compute_channel_analytics(core: Dict, videos_basic: List[Dict], videos_full: Dict[str, Dict]) -> Dict:
    stats = core.get('statistics', {})
    subs = safe_int(stats.get('subscriberCount'))
    views = safe_int(stats.get('viewCount'))
    video_count = safe_int(stats.get('videoCount'))

    # Merge lists with full stats
    merged: List[Dict] = []
    for v in videos_basic:
        vid = v['videoId']
        full = videos_full.get(vid, {})
        st = full.get('statistics', {})
        cd = full.get('contentDetails', {})
        sn = full.get('snippet', {})
        merged.append({
            'videoId': vid,
            'title': sn.get('title') or v.get('title'),
            'publishedAt': sn.get('publishedAt') or v.get('publishedAt'),
            'views': safe_int(st.get('viewCount')),
            'likes': safe_int(st.get('likeCount')),
            'comments': safe_int(st.get('commentCount')),
            'durationSec': parse_iso8601_duration(cd.get('duration', '')),
            'thumbnailUrl': (sn.get('thumbnails', {}).get('medium', {}) or sn.get('thumbnails', {}).get('default', {})).get('url')
        })

    # Time series: uploads per month and views over time
    per_month = {}
    views_series = []
    for it in merged:
        mk = month_key(it['publishedAt'])
        per_month[mk] = per_month.get(mk, 0) + 1
        views_series.append({'t': it['publishedAt'], 'views': it['views']})

    # Top videos by views
    top_by_views = sorted(merged, key=lambda x: x['views'], reverse=True)[:10]

    # Engagement rate (approx): (likes+comments)/views for videos having views>0
    eng_rates = []
    for it in merged:
        v = it['views']
        if v > 0:
            eng_rates.append((it['likes'] + it['comments']) / max(v, 1))
    avg_eng_rate = sum(eng_rates)/len(eng_rates) if eng_rates else 0.0

    # Duration distribution (in minutes rounded buckets)
    buckets = {}
    for it in merged:
        mins = it['durationSec']/60.0
        bucket = f"{int(mins//5)*5}-{int(mins//5)*5 + 4}m"
        buckets[bucket] = buckets.get(bucket, 0) + 1

    # Basic descriptive stats for views
    views_list = [it['views'] for it in merged if it['views'] is not None]
    views_list_sorted = sorted(views_list)
    def percentile(p):
        if not views_list_sorted:
            return 0
        k = (len(views_list_sorted)-1) * (p/100)
        f = math.floor(k)
        c = math.ceil(k)
        if f == c:
            return views_list_sorted[int(k)]
        d0 = views_list_sorted[f] * (c-k)
        d1 = views_list_sorted[c] * (k-f)
        return d0 + d1

    analytics = {
        'channel': {
            'id': core.get('id'),
            'title': core.get('title'),
            'description': core.get('description'),
            'publishedAt': core.get('publishedAt'),
            'country': core.get('country'),
            'thumbnails': core.get('thumbnails'),
        },
        'kpis': {
            'subscribers': subs,
            'totalViews': views,
            'totalVideos': video_count,
            'analyzedVideos': len(merged),
            'avgEngagementRate': avg_eng_rate,
            'views': {
                'mean': (sum(views_list)/len(views_list)) if views_list else 0,
                'median': views_list_sorted[len(views_list_sorted)//2] if views_list_sorted else 0,
                'p90': percentile(90),
            }
        },
        'charts': {
            'uploadsPerMonth': sorted([
                {'month': k, 'count': v} for k, v in per_month.items()
            ], key=lambda x: x['month']),
            'viewsOverTime': sorted(views_series, key=lambda x: x['t']),
            'durationBuckets': sorted([
                {'bucket': k, 'count': v} for k, v in buckets.items()
            ], key=lambda x: x['bucket'])
        },
        'topVideosByViews': [
            {
                'videoId': it['videoId'],
                'title': it['title'],
                'publishedAt': it['publishedAt'],
                'views': it['views'],
                'likes': it['likes'],
                'comments': it['comments'],
                'url': f"https://www.youtube.com/watch?v={it['videoId']}",
                'thumbnailUrl': it.get('thumbnailUrl'),
                'durationSec': it.get('durationSec')
            } for it in top_by_views
        ]
    }
    return analytics
