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

@player_blueprint.route('/get-iframe/<int:content_id>', methods=['GET'])
def get_iframe(content_id):
    content_item = db.session.get(Content, content_id)

    if not content_item or not content_item.page_url:
        return jsonify({'error': 'Content not found'}), 404

    try:
        resp = requests.get(
            content_item.page_url,
            headers=HEADERS,
            impersonate="chrome120",
            timeout=15,
        )

        if resp.status_code != 200:
            return jsonify({'error': f'HTTP {resp.status_code}'}), 502

        soup = BeautifulSoup(resp.text, 'html.parser')
        players = []

        # Ищем iframe внутри блока tabs-block__content
        for frame in soup.select('div.tabs-block__content iframe'):
            src = frame.get('src') or frame.get('data-src')
            if src:
                if 'youtube' not in src.lower() and 'rutube' not in src.lower():
                    players.append({'name': 'Плеер', 'url': src})

        # Если не нашли, ищем просто все iframe на странице
        if not players:
            for frame in soup.find_all('iframe'):
                src = frame.get('src') or frame.get('data-src')
                if src:
                    if 'youtube' not in src.lower() and 'rutube' not in src.lower():
                        players.append({'name': 'Плеер', 'url': src})

        if not players:
            return jsonify({'error': 'No players found'}), 404

        return jsonify({
            'players': players,
            'primary_player': players[0]['url'],
            'content_name': content_item.name,
            'type': content_item.content_type,
        })

    except Exception as e:
        return jsonify({'error': str(e)}), 500