from flask import Blueprint, jsonify
from DataBase.UpdateDB import db, Content

content_blueprint = Blueprint('content', __name__, url_prefix='/api')

@content_blueprint.route('/content/<int:content_id>', methods=['GET'])
def get_content_by_id(content_id):
    item = db.session.get(Content, content_id)
    
    if not item:
        return jsonify({'error': 'Контент не найден'}), 404

    similar_items = []
    
    if item.genres and item.genres != 'Неизвестно':
        first_genre = item.genres.split(',')[0].strip()
        similar = Content.query.filter(
            Content.id != item.id,
            Content.content_type == item.content_type,
            Content.genres.ilike(f'%{first_genre}%')
        ).limit(4).all()

        similar_items = [{
            'id': s.id,
            'name': s.name,
            'year': s.year,
            'poster': s.poster,
            'type': s.content_type
        } for s in similar]

    return jsonify({
        'id': item.id,
        'type': item.content_type,
        'name': item.name,
        'year': item.year,
        'genres': item.genres,
        'countries': item.countries,
        'actors': item.actors,
        'directors': item.directors,
        'time': item.time,
        'description': item.description,
        'poster': item.poster,
        'rating': item.rating,
        'page_url': item.page_url,
        'similar': similar_items
    })