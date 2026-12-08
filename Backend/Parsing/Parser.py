import sys
import os
import re
import random
import time
from urllib.parse import urljoin
from bs4 import BeautifulSoup
from curl_cffi import requests

project_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, project_root)

from DataBase.UpdateDB import db, Content, app

BASE_URL = 'https://kinobar.icu'

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'ru-RU,ru;q=0.9',
}

def fetch_html(url):
    try:
        resp = requests.get(url, headers=HEADERS, impersonate="chrome120", timeout=30)
        if resp.status_code != 200:
            print(f"[-] HTTP {resp.status_code} для {url}")
            return None
        if len(resp.text) < 3000:
            print(f"[-] Короткий ответ ({len(resp.text)}) для {url}")
            return None
        return resp.text
    except Exception as e:
        print(f"[-] Ошибка {url}: {e}")
        return None

def parse_catalog(html):
    soup = BeautifulSoup(html, 'html.parser')
    items = []

    for card in soup.select('article.card.grid-item'):
        link_tag = card.find('a', class_='card__link')
        if not link_tag:
            continue

        href = link_tag.get('href', '')
        full_url = urljoin(BASE_URL, href)

        if '/anime/' in href or '/multfilmy/' in href or '/cartoons/' in href:
            continue

        title_tag = card.find('h3', class_='card__title')
        name_raw = title_tag.get_text(strip=True) if title_tag else ''
        name = re.sub(r'\s*\(\d{4}\)\s*$', '', name_raw).strip()
        
        year = 0
        year_match = re.search(r'\((\d{4})\)', name_raw)
        if year_match:
            year = int(year_match.group(1))

        img_tag = card.find('div', class_='card__img').find('img') if card.find('div', class_='card__img') else None
        poster = ''
        if img_tag:
            src = img_tag.get('src', '')
            poster = src if src.startswith('http') else urljoin(BASE_URL, src)

        desc_tag = card.find('p', class_='card__text')
        short_desc = desc_tag.get_text(strip=True) if desc_tag else ''

        low_name = name.lower()
        low_desc = short_desc.lower()
        
        if 'сезон' in low_name or 'серия' in low_name or 'сезон' in low_desc or 'серия' in low_desc or '/serial/' in href:
            content_type = 'tv-series'
        else:
            content_type = 'movie'

        if name and full_url:
            items.append({
                'url': full_url,
                'name': name,
                'year': year,
                'poster': poster,
                'short_desc': short_desc,
                'content_type': content_type,
            })

    return items

def parse_details(html, base):
    soup = BeautifulSoup(html, 'html.parser')

    description = "Неизвестно"
    desc_tag = soup.find('div', class_='page__text')
    if desc_tag:
        description = desc_tag.get_text(strip=True)[:2000]

    genres = ''
    countries = ''
    directors = ''
    actors = ''
    time_str = ''
    rating = '0'

    info_list = soup.find('ul', class_='page__list')
    if info_list:
        for li in info_list.find_all('li'):
            text = li.get_text(strip=True)
            if 'Жанр:' in text:
                genres = text.replace('Жанр:', '').strip()
            elif 'Страна:' in text:
                countries = text.replace('Страна:', '').strip()
            elif 'Режиссер:' in text:
                directors = text.replace('Режиссер:', '').strip()
            elif 'В ролях:' in text:
                actors = text.replace('В ролях:', '').strip()
            elif 'Время:' in text:
                time_str = text.replace('Время:', '').strip()
            elif 'Рейтинги:' in text:
                imdb_match = re.search(r'IMDb:\s*([\d.]+)', text)
                if imdb_match:
                    rating = imdb_match.group(1)

    return {
        'content_type': base['content_type'],
        'name': base['name'],
        'original_name': '',
        'year': base['year'] if base['year'] > 0 else 2000,
        'genres': genres if genres else 'Неизвестно',
        'countries': countries if countries else 'Неизвестно',
        'actors': actors if actors else 'Неизвестно',
        'directors': directors if directors else 'Неизвестно',
        'time': time_str if time_str else '0',
        'description': description if description else 'Неизвестно',
        'poster': base['poster'],
        'rating': rating,
        'page_url': base['url'],
        'source_url': None,
    }

def parse_movies():
    print("ЗАПУСК ПАРСЕРА KINOBAR.ICU (10 СТРАНИЦ)")
    with app.app_context():
        db.create_all()

    added = 0
    updated = 0
    page = 1
    max_pages = 10

    while page <= max_pages:
        url = f'{BASE_URL}/filmy/page/{page}/' if page > 1 else f'{BASE_URL}/filmy/'
        print(f"[*] Страница {page}...")
        
        html = fetch_html(url)
        if not html:
            break

        catalog_items = parse_catalog(html)
        print(f"  Найдено карточек: {len(catalog_items)}")

        if not catalog_items:
            print("  [-] Пусто. Завершаем.")
            break

        for base in catalog_items:
            full_url = base['url']
            
            with app.app_context():
                existing = Content.query.filter_by(page_url=full_url).first()
                
                if existing:
                    # Если фильм уже есть, обновляем его данные (на случай, если добавили описание или поменялся рейтинг)
                    print(f"  [*] Обновляем: {base['name']}")
                    detail_html = fetch_html(full_url)
                    if not detail_html:
                        continue
                        
                    data = parse_details(detail_html, base)
                    
                    try:
                        # Обновляем поля
                        existing.content_type = data['content_type']
                        existing.name = data['name']
                        existing.year = data['year']
                        existing.genres = data['genres']
                        existing.countries = data['countries']
                        existing.actors = data['actors']
                        existing.directors = data['directors']
                        existing.time = data['time']
                        existing.description = data['description']
                        existing.poster = data['poster']
                        existing.rating = data['rating']
                        
                        db.session.commit()
                        updated += 1
                        print(f"    [+] Обновлен: {data['name']}")
                    except Exception as e:
                        db.session.rollback()
                        print(f"    [-] Ошибка при обновлении: {e}")
                else:
                    # Если фильма нет, парсим и добавляем
                    print(f"  [*] Парсим: {base['name']}")
                    detail_html = fetch_html(full_url)
                    if not detail_html:
                        continue

                    data = parse_details(detail_html, base)
                    
                    try:
                        db.session.add(Content(**data))
                        db.session.commit()
                        added += 1
                        print(f"    [+] {data['content_type'].upper()}: {data['name']}")
                    except Exception as e:
                        db.session.rollback()
                        print(f"    [-] Ошибка: {e}")

            time.sleep(random.uniform(1.5, 3.0))

        page += 1
        time.sleep(random.uniform(3.0, 5.0))

    print(f"\n[*] ГОТОВО. Добавлено новых: {added}, Обновлено старых: {updated}")

if __name__ == '__main__':
    with app.app_context():
        parse_movies()