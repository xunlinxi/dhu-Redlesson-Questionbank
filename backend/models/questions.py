"""
题库数据模型
"""

import os
from backend.json_store import read_json, write_json, serialized
from backend.config import get_data_path, load_config


class QuestionsModel:
    """题库数据模型"""
    
    @staticmethod
    def get_file_path():
        """获取题库文件路径"""
        config = load_config()
        data_path = get_data_path()
        return os.path.join(data_path, config.get('questions_file', 'questions.json'))
    
    @staticmethod
    def load():
        """加载题库数据"""
        return read_json(QuestionsModel.get_file_path(), {"banks": {}, "questions": []})

    @staticmethod
    def save(data):
        write_json(QuestionsModel.get_file_path(), data)

    @staticmethod
    def get_banks():
        """获取所有题库列表"""
        data = QuestionsModel.load()
        banks = data.get('banks', {})
        bank_list = []
        for name, info in banks.items():
            question_count = len([q for q in data.get('questions', []) if q.get('bank') == name])
            bank_list.append({
                "name": name,
                "question_count": question_count,
                "import_time": info.get('import_time', ''),
                "source_file": info.get('source_file', ''),
                "semester": info.get('semester', '')
            })
        return bank_list
    
    @staticmethod
    @serialized
    def replace_bank(bank_name, metadata, questions):
        data = QuestionsModel.load()
        data['banks'][bank_name] = metadata
        data['questions'] = [q for q in data['questions'] if q.get('bank') != bank_name]
        data['questions'].extend(questions)
        QuestionsModel.save(data)

    @staticmethod
    @serialized
    def delete_bank(bank_name):
        """删除题库"""
        data = QuestionsModel.load()
        if bank_name in data.get('banks', {}):
            del data['banks'][bank_name]
            data['questions'] = [q for q in data.get('questions', []) if q.get('bank') != bank_name]
            QuestionsModel.save(data)
            return True
        return False
    
    @staticmethod
    def get_questions(bank=None, q_type=None, chapter=None):
        """获取题目列表"""
        data = QuestionsModel.load()
        questions = data.get('questions', [])
        
        if bank:
            questions = [q for q in questions if q.get('bank') == bank]
        if q_type:
            questions = [q for q in questions if q.get('type') == q_type]
        if chapter:
            questions = [q for q in questions if q.get('chapter') == chapter]
        
        return questions
    
    @staticmethod
    def get_question_by_id(question_id):
        """获取单个题目"""
        data = QuestionsModel.load()
        for q in data.get('questions', []):
            if q.get('id') == question_id:
                return q
        return None
    
    @staticmethod
    @serialized
    def update_question(question_id, update_data):
        """更新题目"""
        data = QuestionsModel.load()
        for i, q in enumerate(data.get('questions', [])):
            if q.get('id') == question_id:
                immutable = {'id', 'bank', 'legacy_id'}
                if any(key in update_data and update_data[key] != q.get(key) for key in immutable):
                    raise ValueError('题目编号和所属题库不可在编辑时更改')
                edited = {**q, **update_data}
                answer, options = edited.get('answer'), edited.get('options')
                if (not isinstance(edited.get('question'), str) or not edited['question'].strip()
                        or not isinstance(answer, list) or not answer or not all(isinstance(a, str) for a in answer)
                        or not isinstance(options, dict)):
                    raise ValueError('请填写题干、选项和答案')
                if edited.get('type') == 'judge':
                    if answer not in (['对'], ['错']):
                        raise ValueError('判断题答案应为对或错')
                elif (edited.get('type') not in ('single', 'multi')
                      or (edited['type'] == 'single' and len(answer) != 1)
                      or len(options) < 2 or any(not isinstance(v, str) or not v.strip() for v in options.values())
                      or (answer != ['无'] and any(a not in options for a in answer))):
                    raise ValueError('题型、选项与答案不匹配')
                data['questions'][i] = edited
                QuestionsModel.save(data)
                return True
        return False
    
    @staticmethod
    @serialized
    def delete_question(question_id):
        """删除题目"""
        data = QuestionsModel.load()
        original_count = len(data.get('questions', []))
        data['questions'] = [q for q in data.get('questions', []) if q.get('id') != question_id]
        
        if len(data['questions']) < original_count:
            QuestionsModel.save(data)
            return True
        return False
    
    @staticmethod
    def get_chapters(bank=None):
        """获取所有章节列表（保持原始顺序）"""
        data = QuestionsModel.load()
        questions = data.get('questions', [])
        
        if bank:
            questions = [q for q in questions if q.get('bank') == bank]
        
        seen = set()
        chapters = []
        for q in questions:
            chapter = q.get('chapter', '未分类')
            if chapter not in seen:
                seen.add(chapter)
                chapters.append(chapter)
        
        return chapters
    
    @staticmethod
    def get_stats():
        """获取统计信息"""
        data = QuestionsModel.load()
        questions = data.get('questions', [])
        banks = data.get('banks', {})
        
        single_count = len([q for q in questions if q.get('type') == 'single'])
        multi_count = len([q for q in questions if q.get('type') == 'multi'])
        judge_count = len([q for q in questions if q.get('type') == 'judge'])
        
        from collections import OrderedDict
        chapters = OrderedDict()
        for q in questions:
            chapter = q.get('chapter', '未分类')
            chapters[chapter] = chapters.get(chapter, 0) + 1
        
        return {
            "total_questions": len(questions),
            "total_banks": len(banks),
            "single_choice_count": single_count,
            "multi_choice_count": multi_count,
            "judge_count": judge_count,
            "chapters": dict(chapters)
        }
    
    @staticmethod
    def get_stats_by_bank():
        """获取按题库分组的统计信息"""
        data = QuestionsModel.load()
        questions = data.get('questions', [])
        
        bank_stats = {}
        for q in questions:
            bank = q.get('bank', '未知题库')
            if bank not in bank_stats:
                bank_stats[bank] = {
                    'total': 0,
                    'single': 0,
                    'multi': 0,
                    'judge': 0,
                    'chapters': {}
                }
            bank_stats[bank]['total'] += 1
            if q.get('type') == 'single':
                bank_stats[bank]['single'] += 1
            elif q.get('type') == 'multi':
                bank_stats[bank]['multi'] += 1
            elif q.get('type') == 'judge':
                bank_stats[bank]['judge'] = bank_stats[bank].get('judge', 0) + 1
            
            chapter = q.get('chapter', '未分类')
            if chapter not in bank_stats[bank]['chapters']:
                bank_stats[bank]['chapters'][chapter] = 0
            bank_stats[bank]['chapters'][chapter] += 1
        
        return bank_stats
