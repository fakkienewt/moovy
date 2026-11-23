from flask import Blueprint, request, jsonify
from sqlalchemy import func
from DataBase.UpdateDB import db, Content
from Services.content_service import split_list

filter_blueprint = Blueprint('filter', __name__, url_prefix='/api')

@filter_blueprint.route('/filter-options', methods=['GET', 'OPTIONS'])
def get_filter_options():
    if request.method == 'OPTIONS':
        return jsonify({}), 200

    content_type = (request.args.get('type') or '').strip().lower()

    query = Content.query
    if content_type and content_type != 'all':
        query = query.filter(Content.content_type == content_type)

    genres = set()
    years = set()
    countries = set()

    for (value,) in db.session.query(func.lower(Content.genres)).distinct().all():
        for item in split_list(value):
            if item:
                genres.add(item)

    for (value,) in db.session.query(func.lower(Content.countries)).distinct().all():
        for item in split_list(value):
            if item:
                countries.add(item)

    for (value,) in db.session.query(Content.year).distinct().all():
        if value:
            years.add(str(value))

    sorted_years = sorted(years, key=int, reverse=True)

    return jsonify({
        'genres': sorted(genres),
        'years': sorted_years,
        'countries': sorted(countries),
    })

@filter_blueprint.route('/suggestions', methods=['GET', 'OPTIONS'])
def suggestions_route():
    if request.method == 'OPTIONS':
        return jsonify({}), 200

    search_category = (request.args.get('search_category') or 'director').strip().lower()
    query = (request.args.get('q') or '').strip()

    try:
        limit = int(request.args.get('limit', 5))
    except (TypeError, ValueError):
        limit = 5

    if search_category not in ('director', 'actor') or not query:
        return jsonify([])

    content_type = (request.args.get('type') or '').strip().lower()

    return jsonify(get_suggestions(search_category, query, content_type, limit))


def get_suggestions(search_category, query, content_type, limit):
    column_name = 'directors' if search_category == 'director' else 'actors'

    lowercase_query = query.lower()
    matches = set()

    column = getattr(Content, column_name)

    q = db.session.query(column).filter(column.ilike(f'%{query}%')).distinct().limit(1000)

    if content_type and content_type != 'all':
        q = q.filter(Content.content_type == content_type)

    for (value,) in q.all():
        for item in split_list(value):
            if item and lowercase_query in item.lower():
                matches.add(item)

    return sorted(matches)[:limit]