import os
import re
import glob
import shutil
import tempfile
from typing import List, Dict, Tuple, Optional
from fastapi import HTTPException

import yt_dlp as ytdlp

SIZE_UNITS = ['B','KB','MB','GB','TB']

def human_size(n: Optional[int]) -> Optional[str]:
    if not n or n <= 0:
        return None
    i = 0
    f = float(n)
    while f >= 1024 and i < len(SIZE_UNITS)-1:
        f /= 1024.0
        i += 1
    return f"{f:.1f} {SIZE_UNITS[i]}"

async def list_resolutions(video_url: str) -> List[Dict]:
    opts = {
        'quiet': True,
        'no_warnings': True,
        'skip_download': True,
        'noplaylist': True,
    }
    try:
        with ytdlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(video_url, download=False)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

    fmts = info.get('formats', [])
    by_height: Dict[int, Dict] = {}
    for f in fmts:
        vcodec = f.get('vcodec')
        acodec = f.get('acodec')
        height = f.get('height')
        if not height or vcodec in (None, 'none'):
            continue
        entry = by_height.get(height) or {
            'height': height,
            'fps': f.get('fps'),
            'progressive': False,
            'best_progressive': None,
            'best_video': None,
            'ext': f.get('ext') or 'mp4',
            'size': f.get('filesize') or f.get('filesize_approx'),
        }
        # Prefer progressive if available
        if acodec not in (None, 'none'):
            entry['progressive'] = True
            # keep the largest progressive size
            size = f.get('filesize') or f.get('filesize_approx') or 0
            prev = entry['best_progressive'] or {}
            prev_size = prev.get('filesize') or prev.get('filesize_approx') or -1
            if size >= prev_size:
                entry['best_progressive'] = f
                entry['ext'] = f.get('ext') or entry['ext']
                entry['size'] = size or entry['size']
        else:
            # video-only, track best video for this height
            bv = entry['best_video']
            if not bv or (f.get('tbr') or 0) > (bv.get('tbr') or 0):
                entry['best_video'] = f
                entry['ext'] = f.get('ext') or entry['ext']
                entry['size'] = (f.get('filesize') or f.get('filesize_approx') or entry['size'])
        by_height[height] = entry

    out = []
    for h, e in by_height.items():
        label = f"{h}p"
        typ = 'progressive' if e['progressive'] else 'dash'
        out.append({
            'height': h,
            'label': label,
            'fps': e.get('fps'),
            'type': typ,
            'ext': (e.get('best_progressive') or e).get('ext', 'mp4'),
            'size': human_size(e.get('size')),
        })
    # sort ascending by height
    out.sort(key=lambda x: x['height'])
    return out

async def download_video_to_temp(video_url: str, height: int) -> Tuple[str, str, callable]:
    temp_dir = tempfile.mkdtemp(prefix='vidlytics_')
    outtmpl = os.path.join(temp_dir, '%(title).100s-%(id)s.%(ext)s')

    # Try progressive first; fallback to merged (requires ffmpeg)
    format_str = f"best[height={height}][acodec!=none]/best[height<={height}][acodec!=none]"
    merge_format_str = f"bestvideo[height={height}]+bestaudio/bestvideo[height<={height}]+bestaudio/best[height<={height}]"

    ydl_opts = {
        'quiet': True,
        'no_warnings': True,
        'noplaylist': True,
        'outtmpl': outtmpl,
        'merge_output_format': 'mp4',
        'postprocessors': [{
            'key': 'FFmpegVideoConvertor',
            'preferedformat': 'mp4'
        }],
    }

    try:
        with ytdlp.YoutubeDL({**ydl_opts, 'format': format_str}) as ydl:
            info = ydl.extract_info(video_url, download=True)
    except Exception:
        # Retry with merge (may require ffmpeg)
        try:
            with ytdlp.YoutubeDL({**ydl_opts, 'format': merge_format_str}) as ydl:
                info = ydl.extract_info(video_url, download=True)
        except Exception as e:
            # Cleanup temp_dir before raising
            shutil.rmtree(temp_dir, ignore_errors=True)
            raise HTTPException(status_code=400, detail=str(e))

    vid = info.get('id')
    title = info.get('title') or 'video'

    # Find the final file in temp_dir
    files = sorted(glob.glob(os.path.join(temp_dir, f"*-{vid}.*")), key=os.path.getmtime, reverse=True)
    if not files:
        # Fallback to any file in temp_dir
        files = sorted(glob.glob(os.path.join(temp_dir, '*')), key=os.path.getmtime, reverse=True)
    if not files:
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise HTTPException(status_code=500, detail='File not created')

    file_path = files[0]
    ext = os.path.splitext(file_path)[1]
    safe_title = re.sub(r'[^\w\-\. ]', '_', title).strip()[:80] or 'video'
    file_name = f"{safe_title}-{vid}{ext}"

    def cleanup():
        shutil.rmtree(temp_dir, ignore_errors=True)

    return file_path, file_name, cleanup
