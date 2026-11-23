from flask import Blueprint, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from DataBase.UpdateDB import db, Users, Content

profile_all_blueprint = Blueprint('profile_all', __name__, url_prefix='/api')

def split_list(value: str) -> list:
    if not value:
        return []
    return [item.strip() for item in value.split(',') if item.strip()]

def get_content_details(keys: list) -> list:
    valid_ids = []
    for key in keys:
        if ':' in key:
            id_str = key.split(':', 1)[1]
            if id_str.isdigit():
                valid_ids.append(int(id_str))
    
    if not valid_ids:
        return []
        
    rows = Content.query.filter(Content.id.in_(valid_ids)).all()
    
    return [{
        'id': row.id,
        'name': row.name,
        'year': row.year,
        'poster': row.poster,
        'rating': row.rating,
        'type': row.content_type
    } for row in rows]

@profile_all_blueprint.route('/profile', methods=['GET'])
@jwt_required()
def get_profile_data():
    identity_data = get_jwt_identity()
    
    try:
        user_id = int(identity_data)
    except (TypeError, ValueError):
        return jsonify({'error': 'Неверный формат идентификатора'}), 400

    user = db.session.get(Users, user_id)
    if not user:
        return jsonify({'error': 'Пользователь не найден'}), 404

    watching_now = split_list(user.watching_now)
    watch_later = split_list(user.watch_later)
    watched = split_list(user.watched)
    
    all_keys = list(set(watching_now + watch_later + watched))
    content = get_content_details(all_keys)

    return jsonify({
        'content': content,
        'state': {
            'watching_now': watching_now,
            'watch_later': watch_later,
            'watched': watched,
        }
    }), 200