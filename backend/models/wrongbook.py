"""
错题本数据模型
"""

import os
from backend.json_store import read_json, write_json, serialized
from datetime import datetime
from backend.config import get_data_path
from backend.models.questions import QuestionsModel


class WrongbookModel:
    """错题本数据模型"""
    
    @staticmethod
    def get_file_path():
        """获取错题本文件路径"""
        return os.path.join(get_data_path(), 'wrongbook.json')
    
    @staticmethod
    def load():
        """加载错题本数据"""
        return read_json(WrongbookModel.get_file_path(), {"wrong_questions": []})

    @staticmethod
    def save(data):
        write_json(WrongbookModel.get_file_path(), data)

    @staticmethod
    def get_wrong_questions(bank=None):
        """获取错题列表"""
        data = WrongbookModel.load()
        wrong_questions = data.get('wrong_questions', [])
        
        if bank:
            wrong_questions = [q for q in wrong_questions if q.get('bank') == bank]
        
        return wrong_questions
    
    @staticmethod
    def get_stats():
        """获取错题本统计，按题库分组"""
        data = WrongbookModel.load()
        wrong_questions = data.get('wrong_questions', [])
        
        bank_stats = {}
        for q in wrong_questions:
            bank = q.get('bank', '未知题库')
            if bank not in bank_stats:
                bank_stats[bank] = {'total': 0, 'single': 0, 'multi': 0, 'judge': 0}
            bank_stats[bank]['total'] += 1
            if q.get('type') == 'single':
                bank_stats[bank]['single'] += 1
            elif q.get('type') == 'multi':
                bank_stats[bank]['multi'] += 1
            elif q.get('type') == 'judge':
                bank_stats[bank]['judge'] += 1
        
        return bank_stats, len(wrong_questions)
    
    @staticmethod
    @serialized
    def add_wrong_question(question_id, user_answer, bank=None):
        """同一题库内累计次数。旧题即使已下架，也能用错题本里的记录复练。"""
        data = WrongbookModel.load()
        wrong_questions = data['wrong_questions']
        question = QuestionsModel.get_question_by_id(question_id)
        if not bank and question:
            bank = question['bank']

        for entry in wrong_questions:
            if entry.get('id') == question_id and entry.get('bank') == bank:
                entry['wrong_count'] = entry.get('wrong_count', 1) + 1
                entry['last_wrong_answer'] = user_answer
                break
        else:
            if not question or question['bank'] != bank:
                return False
            wrong_questions.append({
                **question, 'added_time': datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                'wrong_count': 1, 'last_wrong_answer': user_answer
            })

        WrongbookModel.save(data)
        return True
    
    @staticmethod
    @serialized
    def remove_question(question_id, bank=None):
        """从错题本移除单个题目"""
        data = WrongbookModel.load()
        matches = [q for q in data['wrong_questions']
                   if q.get('id') == question_id and (not bank or q.get('bank') == bank)]
        if len(matches) != 1:
            return False
        data['wrong_questions'].remove(matches[0])
        WrongbookModel.save(data)
        return True
    
    @staticmethod
    @serialized
    def clear_by_bank(bank_name):
        """清空某个题库的所有错题"""
        data = WrongbookModel.load()
        original_count = len(data.get('wrong_questions', []))
        data['wrong_questions'] = [q for q in data.get('wrong_questions', []) if q.get('bank') != bank_name]
        
        removed = original_count - len(data['wrong_questions'])
        WrongbookModel.save(data)
        return removed
    
    @staticmethod
    @serialized
    def clear():
        """清空整个错题本"""
        WrongbookModel.save({"wrong_questions": []})
