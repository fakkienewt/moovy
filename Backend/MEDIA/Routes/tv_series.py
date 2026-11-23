from flask import Blueprint, jsonify
from DataBase.UpdateDB import Content

tv_series_blueprint = Blueprint('tv_series', __name__, url_prefix='/api')

@tv_series_blueprint.route('/tv-series', methods=['GET'])
def get_tv_series():
    items = Content.query.filter_by(content_type='tv-series').all()
    result = [{
        'id': item.id, 'name': item.name, 'year': item.year,
        'poster': item.poster, 'genres': item.genres, 'countries': item.countries,
        'actors': item.actors, 'directors': item.directors, 'time': item.time,
        'description': item.description, 'rating': item.rating, 'page_url': item.page_url,
        'type': 'tv-series'
    } for item in items]
    return jsonify(result)