from sqlalchemy import func, cast, Float
from DataBase.UpdateDB import db, Content

def _parse_pagination_number(value, default, maximum=None):
    try:
        result = int(value)
    except (TypeError, ValueError):
        result = default
    if result < 1: result = default
    if maximum is not None: result = min(result, maximum)
    return result

def _content_filters(args):
    filters = []
    if genre := (args.get('genre') or '').strip():
        filters.append(Content.genres.ilike(f'%{genre}%'))
    if country := (args.get('country') or '').strip():
        filters.append(Content.countries.ilike(f'%{country}%'))
    if director := (args.get('director') or '').strip():
        filters.append(Content.directors.ilike(f'%{director}%'))
    if actor := (args.get('actor') or '').strip():
        filters.append(Content.actors.ilike(f'%{actor}%'))
    if search := (args.get('search') or '').strip():
        filters.append(Content.name.ilike(f'%{search}%'))
    if (year := (args.get('year') or '').strip()).isdigit():
        filters.append(Content.year == int(year))
    return filters

def get_paginated_content(args):
    content_type = (args.get('type') or '').strip().lower()
    page = _parse_pagination_number(args.get('page'), 1)
    limit = _parse_pagination_number(args.get('limit'), 16, 16)
    sort_type = (args.get('sort') or 'default').strip().lower()
    rating_sort = sort_type in ('rating_asc', 'rating_desc')

    query = Content.query

    if content_type and content_type != 'all':
        query = query.filter(Content.content_type == content_type)

    query = query.filter(*_content_filters(args))

    if rating_sort:
        order_col = cast(Content.rating, Float).desc() if sort_type == 'rating_desc' else cast(Content.rating, Float).asc()
        query = query.order_by(order_col, Content.id)
    else:
        query = query.order_by(Content.id)

    total_items = query.count()
    total_pages = max(1, (total_items + limit - 1) // limit)
    current_page = min(page, total_pages)
    
    rows = query.offset((current_page - 1) * limit).limit(limit).all()

    return {
        'items': [{
            'id': row.id, 'type': row.content_type, 'name': row.name, 'year': row.year,
            'genres': row.genres, 'countries': row.countries, 'actors': row.actors,
            'directors': row.directors, 'time': row.time, 'description': row.description,
            'poster': row.poster, 'rating': row.rating, 'page_url': row.page_url
        } for row in rows],
        'totalItems': total_items,
        'totalPages': total_pages,
        'currentPage': current_page,
    }

def split_list(value):
    return [item.strip() for item in value.split(',') if item.strip()] if value else []