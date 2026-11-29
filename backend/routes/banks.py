"""
题库管理路由
"""

import os
import tempfile
import shutil
import unicodedata
import re as regex
from zipfile import BadZipFile
from docx.opc.exceptions import PackageNotFoundError
from datetime import datetime
from flask import Blueprint, request, jsonify
from backend.config import UPLOAD_FOLDER, allowed_file
from backend.models.questions import QuestionsModel
from backend.parser import parse_file

banks_bp = Blueprint('banks', __name__)


@banks_bp.route('/api/banks', methods=['GET'])
def get_banks():
    """获取所有题库列表"""
    bank_list = QuestionsModel.get_banks()
    return jsonify({
        "success": True,
        "banks": bank_list
    })


@banks_bp.route('/api/banks/<path:bank_name>', methods=['DELETE'])
def delete_bank(bank_name):
    """删除题库"""
    if QuestionsModel.delete_bank(bank_name):
        return jsonify({
            "success": True,
            "message": f"题库 '{bank_name}' 已删除"
        })
    return jsonify({
        "success": False,
        "error": "题库不存在"
    }), 404


@banks_bp.route('/api/import', methods=['POST'])
def import_questions():
    """导入题库
    
    支持 .txt 文件直接导入
    支持 .doc/.docx 文件自动转换为文本后导入
    """
    if 'file' not in request.files:
        return jsonify({
            "success": False,
            "error": "没有上传文件"
        }), 400
    
    file = request.files['file']
    bank_name = request.form.get('bank_name', '').strip()
    
    if file.filename == '':
        return jsonify({
            "success": False,
            "error": "没有选择文件"
        }), 400
    
    if not allowed_file(file.filename):
        return jsonify({
            "success": False,
            "error": "不支持的文件格式，请上传 .txt、.doc、.docx 或 .pdf 文件"
        }), 400
    
    temporary_dir = None
    try:
        original_filename = file.filename
        ext = os.path.splitext(original_filename)[1].lower()
        
        # 清理文件名中的特殊字符，但保留中文
        safe_filename = unicodedata.normalize('NFKC', original_filename)
        safe_filename = regex.sub(r'[<>:"/\\|?*]', '_', safe_filename)
        
        # 如果文件名为空或只有扩展名，使用时间戳
        if not safe_filename or safe_filename.startswith('.'):
            safe_filename = f"upload_{datetime.now().strftime('%Y%m%d_%H%M%S')}{ext}"
        
        temporary_dir = tempfile.mkdtemp(prefix='import-', dir=UPLOAD_FOLDER)
        file_path = os.path.join(temporary_dir, safe_filename)
        file.save(file_path)
        
        questions, extracted_name, semester_display, warnings = parse_file(file_path, bank_name or None, with_warnings=True)
        
        # 如果没有指定题库名称，使用提取的名称
        if not bank_name:
            bank_name = extracted_name
        
        if not questions:
            return jsonify({
                "success": False,
                "error": "未能从文件中解析出题目，请检查文件格式"
            }), 400
        
        QuestionsModel.replace_bank(bank_name, {
            "source_file": original_filename,
            "import_time": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "semester": semester_display,
        }, questions)

        return jsonify({
            "success": True,
            "message": f"成功导入 {len(questions)} 道题目到题库 '{bank_name}'",
            "question_count": len(questions),
            "warnings": warnings
        })
    
    except (BadZipFile, PackageNotFoundError):
        return jsonify(success=False, error='无法读取 DOCX，请检查文档格式'), 400
    except ValueError as e:
        return jsonify(success=False, error=str(e)), 400
    except Exception as e:
        return jsonify({
            "success": False,
            "error": f"导入失败: {str(e)}"
        }), 500

    finally:
        if temporary_dir:
            shutil.rmtree(temporary_dir, ignore_errors=True)
