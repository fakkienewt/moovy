# from flask import Blueprint, jsonify
# from bs4 import BeautifulSoup
# from urllib.parse import urljoin
# from curl_cffi import requests
# from DataBase.UpdateDB import db, Content

# player_blueprint = Blueprint('player', __name__, url_prefix='/api')

# HEADERS = {
#     'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
#     'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
#     'Accept-Language': 'ru-RU,ru;q=0.9',
#     'Referer': 'https://kinobar.icu/',
# }

# BASE_URL = 'https://kinobar.icu'

# @player_blueprint.route('/get-iframe/<int:content_id>', methods=['GET'])
# def get_iframe(content_id):
#     content_item = db.session.get(Content, content_id)

#     if not content_item or not content_item.page_url:
#         return jsonify({'error': 'Content not found'}), 404

#     try:
#         resp = requests.get(
#             content_item.page_url,
#             headers=HEADERS,
#             impersonate="chrome120",
#             timeout=15,
#         )

#         if resp.status_code != 200:
#             return jsonify({'error': f'HTTP {resp.status_code}'}), 502

#         soup = BeautifulSoup(resp.text, 'html.parser')
#         players = []

#         # Ищем iframe внутри блока tabs-block__content
#         for frame in soup.select('div.tabs-block__content iframe'):
#             src = frame.get('src') or frame.get('data-src')
#             if src:
#                 if 'youtube' not in src.lower() and 'rutube' not in src.lower():
#                     players.append({'name': 'Плеер', 'url': src})

#         if not players:
#             for frame in soup.find_all('iframe'):
#                 src = frame.get('src') or frame.get('data-src')
#                 if src:
#                     if 'youtube' not in src.lower() and 'rutube' not in src.lower():
#                         players.append({'name': 'Плеер', 'url': src})

#         if not players:
#             return jsonify({'error': 'No players found'}), 404

#         return jsonify({
#             'players': players,
#             'primary_player': players[0]['url'],
#             'content_name': content_item.name,
#             'type': content_item.content_type,
#         })

#     except Exception as e:
#         return jsonify({'error': str(e)}), 500


import random
import time
from flask import Blueprint, jsonify
from bs4 import BeautifulSoup
from urllib.parse import urljoin
from curl_cffi import requests
from DataBase.UpdateDB import db, Content

player_blueprint = Blueprint('player', __name__, url_prefix='/api')

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'ru-RU,ru;q=0.9',
    'Referer': 'https://kinobar.icu/',
}

BASE_URL = 'https://kinobar.icu'

PROXIES = [
    "http://gymurqda:pgljeqdpnhf1@45.38.107.97:6014",
    "http://gymurqda:pgljeqdpnhf1@198.23.243.226:6361",
    "http://gymurqda:pgljeqdpnhf1@38.154.185.97:6370",
    "http://gymurqda:pgljeqdpnhf1@198.46.161.42:5092",
    "http://gymurqda:pgljeqdpnhf1@64.137.10.153:5803",
    "http://gymurqda:pgljeqdpnhf1@104.164.49.38:7693",
    "http://gymurqda:pgljeqdpnhf1@23.26.71.145:5628",
    "http://gymurqda:pgljeqdpnhf1@104.239.107.47:5699",
    "http://gymurqda:pgljeqdpnhf1@23.27.208.120:5830",
    "http://gymurqda:pgljeqdpnhf1@23.229.19.94:8689",
]

_player_cache = {}
CACHE_TTL = 1800 


def _get_cached(content_id):
    entry = _player_cache.get(content_id)
    if entry and time.time() < entry['expires']:
        return entry['data']
    if entry:
        del _player_cache[content_id]
    return None

def _set_cache(content_id, data):
    _player_cache[content_id] = {
        'data': data,
        'expires': time.time() + CACHE_TTL,
    }

def _fetch_with_proxy(url, max_retries=3):
    """Пробует несколько прокси, если один падает."""
    tried = set()
    for _ in range(min(max_retries, len(PROXIES))):
        proxy = random.choice(PROXIES)
        while proxy in tried and len(tried) < len(PROXIES):
            proxy = random.choice(PROXIES)
        tried.add(proxy)

        try:
            resp = requests.get(
                url,
                headers=HEADERS,
                impersonate="chrome120",
                proxy=proxy,
                timeout=15,
            )
            if resp.status_code == 200 and len(resp.text) > 3000:
                return resp.text
        except Exception:
            continue
    return None


@player_blueprint.route('/get-iframe/<int:content_id>', methods=['GET'])
def get_iframe(content_id):
    cached = _get_cached(content_id)
    if cached:
        return jsonify(cached)

    content_item = db.session.get(Content, content_id)
    if not content_item or not content_item.page_url:
        return jsonify({'error': 'Content not found'}), 404

    try:
        html = _fetch_with_proxy(content_item.page_url)
        if not html:
            return jsonify({'error': 'Failed to fetch page'}), 502

        soup = BeautifulSoup(html, 'html.parser')
        players = []

        for frame in soup.select('div.tabs-block__content iframe'):
            src = frame.get('src') or frame.get('data-src')
            if src and 'youtube' not in src.lower() and 'rutube' not in src.lower():
                players.append({'name': 'Плеер', 'url': src})

        if not players:
            for frame in soup.find_all('iframe'):
                src = frame.get('src') or frame.get('data-src')
                if src and 'youtube' not in src.lower() and 'rutube' not in src.lower():
                    players.append({'name': 'Плеер', 'url': src})

        if not players:
            return jsonify({'error': 'No players found'}), 404

        result = {
            'players': players,
            'primary_player': players[0]['url'],
            'content_name': content_item.name,
            'type': content_item.content_type,
        }

        _set_cache(content_id, result)

        return jsonify(result)

    except Exception as e:
        return jsonify({'error': str(e)}), 500