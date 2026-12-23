/**
 * 题目数据管理模块
 */

const Questions = {
    _data: null,
    _loaded: false,
    _loadingPromise: null,
    DATA_VERSION: 8,

    _isValidCache(cached) {
        return !!(cached && cached.banks && cached._version === this.DATA_VERSION &&
            Object.values(cached.banks).every(bank => Array.isArray(bank.questions)));
    },

    async init() {
        if (this._loaded) return true;

        if (this._loadingPromise) {
            return this._loadingPromise;
        }

        this._loadingPromise = this._doInit();
        try {
            return await this._loadingPromise;
        } finally {
            this._loadingPromise = null;
        }
    },

    // 只替换上一版原封未动的预置库，自建库、已编辑库和用户的删除选择优先。
    migratePreviousBanks(cached, data) {
        const original = cached._version === 2 ? {
            "毛泽东思想和中国特色社会主义理论体系概论": [100161, 4192853219],
            "马克思主义基本原理": [37360, 1530761659],
            "习近平新时代中国特色社会主义思想概论": [96794, 4124960811],
            "中国近代史纲要": [128465, 468675238],
            "思想道德与法治": [70401, 1187002053],
        } : {
            "毛泽东思想和中国特色社会主义理论体系概论": [86297, 2050816611],
            "中国近代史纲要": [109410, 2181764087],
            "习近平新时代中国特色社会主义思想概论": [24631, 3049010853],
            "思想道德与法治": [59933, 1528973706],
            "马克思主义基本原理": [31156, 2798934528],
        };
        const renamed = new Map(Object.entries(data.banks)
            .filter(([, bank]) => bank.previous_bank_name)
            .map(([name, bank]) => [bank.previous_bank_name, name]));
        for (const name of Object.keys(original)) {
            if (!Object.hasOwn(cached.banks, name)) delete data.banks[renamed.get(name) || name];
        }
        for (const [name, bank] of Object.entries(cached.banks)) {
            if (!Array.isArray(bank.questions)) continue;
            const signature = Object.hasOwn(original, name) && original[name];
            if (signature) {
                const text = JSON.stringify(bank.questions);
                let hash = 2166136261;
                for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
                if (text.length === signature[0] && (hash >>> 0) === signature[1]) continue;
            }
            const target = renamed.get(name) || name;
            const preserved = target === name ? bank : {...bank, questions: bank.questions.map(q => ({...q, bank: target}))};
            Object.defineProperty(data.banks, target, {value: preserved, enumerable: true, configurable: true, writable: true});
        }
    },

    async loadPreset(options) {
        const response = await fetch('./data/questions.json', options);
        if (!response.ok) throw new Error('预置题库下载失败，请联网后重试');
        const data = {...await response.json(), _version: this.DATA_VERSION};
        if (!this._isValidCache(data) || !Object.keys(data.banks).length ||
            Object.values(data.banks).some(bank => !bank.questions.length)) {
            throw new Error('预置题库数据不完整，请稍后重试');
        }
        return data;
    },

    async _doInit() {
        try {
            const cached = Storage.getQuestions();
            if (this._isValidCache(cached)) {
                this._data = cached;
                this._loaded = true;
                console.log('从缓存加载题库数据 (v' + (cached._version || '?') + ')');
                return true;
            }

            let data = await this.loadPreset({cache: 'no-cache'});
            if (cached?._version === 4 && cached.banks) {
                // v4 already has the term-based banks. Insert only the restored reference question.
                const name = '习近平新时代中国特色社会主义思想概论_2025-2026_2';
                const previous = cached.banks[name]?.questions;
                const published = data.banks[name]?.questions || [];
                const index = published.findIndex(q => q.id === '250202314-df8611d19008');
                if (Array.isArray(previous) && index >= 0 && !previous.some(q => q.id === published[index].id)) {
                    const next = previous.findIndex(q => q.id === published[index + 1]?.id);
                    previous.splice(next < 0 ? previous.length : next, 0, published[index]);
                }
            }
            if ([4, 5, 6, 7].includes(cached?._version) && cached.banks) {
                const banks = {...cached.banks};
                for (const [version, name] of [
                    [6, '马克思主义基本原理_2026-2027_1'],
                    [7, '中国近现代史纲要_2026-2027_1'],
                    [8, '思想道德与法治_2026-2027_1'],
                ]) {
                    if (cached._version >= version || Object.hasOwn(banks, name)) continue;
                    if (!data.banks[name]) throw new Error('缺少新版预置题库：' + name);
                    banks[name] = data.banks[name];
                }
                data = {...cached, banks, _version: this.DATA_VERSION};
            }
            if ([2, 3].includes(cached?._version) && cached.banks) this.migratePreviousBanks(cached, data);
            this._data = data;
            this._loaded = true;
            Storage.setQuestions(data);
            return true;
        } catch (e) {
            console.error('加载题库失败:', e);
        }

        return false;
    },

    /**
     * 获取所有题库列表
     */
    getBankList() {
        if (!this._data) return [];
        
        return Object.entries(this._data.banks).map(([name, data]) => ({
            name: name,
            totalQuestions: data.questions ? data.questions.length : 0,
            singleCount: data.questions ? data.questions.filter(q => q.type === 'single').length : 0,
            multiCount: data.questions ? data.questions.filter(q => q.type === 'multi').length : 0,
            judgeCount: data.questions ? data.questions.filter(q => q.type === 'judge').length : 0,
            chapters: data.chapters || [],
            semester: data.semester || '',
            source_file: data.source_file || '',
            import_time: data.import_time || ''
        }));
    },

    /**
     * 获取所有题目
     */
    getAllQuestions() {
        if (!this._data) return [];
        let all = [];
        for (const bank of Object.values(this._data.banks)) {
            if (bank.questions) {
                all = all.concat(bank.questions);
            }
        }
        return all;
    },

    /**
     * 获取指定题库的题目
     */
    getByBank(bankName) {
        if (!this._data || !this._data.banks[bankName]) return [];
        return this._data.banks[bankName].questions || [];
    },

    /**
     * 获取指定章节的题目
     */
    getByChapter(bankName, chapter) {
        const questions = this.getByBank(bankName);
        if (!chapter || chapter === 'all') return questions;
        return questions.filter(q => q.chapter === chapter);
    },

    /**
     * 获取随机题目
     */
    getRandom(bankName, count, options = {}) {
        let questions = this.getByBank(bankName);
        
        // 按章节筛选
        if (options.chapter && options.chapter !== 'all') {
            questions = questions.filter(q => q.chapter === options.chapter);
        }
        
        // 按类型筛选
        if (options.type && options.type !== 'all') {
            questions = questions.filter(q => q.type === options.type);
        }
        
        // 随机打乱
        const shuffled = [...questions].sort(() => Math.random() - 0.5);
        
        return shuffled.slice(0, count);
    },

    /**
     * 获取顺序题目
     */
    getSequence(bankName, startIndex = 0, count = 10, options = {}) {
        let questions = this.getByBank(bankName);
        
        // 按章节筛选
        if (options.chapter && options.chapter !== 'all') {
            questions = questions.filter(q => q.chapter === options.chapter);
        }
        
        // 按类型筛选
        if (options.type && options.type !== 'all') {
            questions = questions.filter(q => q.type === options.type);
        }
        
        return questions.slice(startIndex, startIndex + count);
    },

    /**
     * 获取题库统计信息
     */
    getStats(bankName) {
        const questions = this.getByBank(bankName);
        const chapters = {};
        
        questions.forEach(q => {
            const chapter = q.chapter || '未分类';
            if (!chapters[chapter]) {
                chapters[chapter] = { total: 0, single: 0, multi: 0 };
            }
            chapters[chapter].total++;
            if (q.type === 'single') chapters[chapter].single++;
            if (q.type === 'multi') chapters[chapter].multi++;
        });
        
        return {
            total: questions.length,
            single: questions.filter(q => q.type === 'single').length,
            multi: questions.filter(q => q.type === 'multi').length,
            judge: questions.filter(q => q.type === 'judge').length,
            chapters: chapters
        };
    },

    /**
     * 搜索题目
     */
    search(keyword, bankName = null) {
        const results = [];
        const banks = bankName ? { [bankName]: this._data.banks[bankName] } : this._data.banks;
        
        for (const [name, data] of Object.entries(banks)) {
            if (!data || !data.questions) continue;
            
            const matches = data.questions.filter(q => 
                q.question.includes(keyword) ||
                Object.values(q.options || {}).some(v => v.includes(keyword))
            );
            
            matches.forEach(q => {
                results.push({ ...q, bank: name });
            });
        }
        
        return results;
    },

    /**
     * 获取题库的章节列表
     */
    getChapters(bankName) {
        if (!this._data || !this._data.banks[bankName]) return [];
        return this._data.banks[bankName].chapters || [];
    },

    /**
     * 获取总题目数
     */
    getTotalCount() {
        if (!this._data) return 0;
        let total = 0;
        for (const bank of Object.values(this._data.banks)) {
            total += (bank.questions || []).length;
        }
        return total;
    }
};

// 导出
window.Questions = Questions;
