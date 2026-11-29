"""
配置相关路由
"""

import os
from flask import Blueprint, request, jsonify
from backend.config import BASE_DIR, load_config, save_config
from backend.routes.client import is_local_request
from backend.json_store import serialized

config_bp = Blueprint('config', __name__)


@config_bp.route('/api/config', methods=['GET'])
def get_config():
    """获取配置"""
    config = load_config()
    return jsonify({
        "success": True,
        "config": config
    })


@config_bp.route('/api/config', methods=['POST'])
@serialized
def update_config():
    """更新配置"""
    if not is_local_request():
        return jsonify(success=False, error="请在服务器本机修改存储设置"), 403
    try:
        new_config = {**load_config(), **request.get_json()}
        filename = new_config.get('questions_file')
        if not isinstance(filename, str) or os.path.basename(filename) != filename or not filename.lower().endswith('.json'):
            return jsonify(success=False, error="题库文件名须为 JSON 文件名"), 400

        # 验证数据路径
        data_path = new_config.get('data_path', '')
        if not isinstance(data_path, str) or not data_path.strip():
            return jsonify(success=False, error="请填写有效的数据目录"), 400
        os.makedirs(os.path.join(BASE_DIR, data_path), exist_ok=True)

        save_config(new_config)
        return jsonify({
            "success": True,
            "message": "配置已更新"
        })
    except Exception as e:
        return jsonify({
            "success": False,
            "error": str(e)
        }), 400
