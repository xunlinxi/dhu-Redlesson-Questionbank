/**
 * 题库刷题系统前端逻辑
 */

// ==================== 全局状态 ====================
let currentPage = 'dashboard';
let practiceQuestions = [];
let currentQuestionIndex = 0;
let selectedAnswers = [];
let correctCount = 0;
let wrongCount = 0;
let currentBankName = '';
let editingQuestionId = null;
let serverOnline = true;
let healthCheckInterval = null;
let practiceTimer = null;
let practiceFinishing = null;
let practiceFinished = false;
let remainingTime = 0;
let isExamMode = false;  // 模拟考试模式
let questionResults = []; // 存储每道题的作答结果
let lastPracticeSettings = null; // 保存上次练习设置
let isBackMode = false; // 背题库模式：仅显示正确选项
let editOptionsState = []; // 编辑弹窗中当前的选项列表
let currentPracticeMode = 'random'; // 当前做题模式：random/exam/sequence/wrong
let currentWrongBankName = ''; // 错题本当前题库
let currentProgressId = null; // 当前进度ID（用于覆盖保存）
let navCurrentPage = 1; // 答题卡当前页码
const NAV_PAGE_SIZE = 56; // 答题卡每页显示数量

// ==================== 题型辅助函数 ====================
function getTypeLabel(type) {
    if (type === 'multi') return '多选题';
    if (type === 'judge') return '判断题';
    return '单选题';
}
function getTypeClass(type) {
    if (type === 'multi') return 'multi';
    if (type === 'judge') return 'judge';
    return '';
}
function isMultiSelect(type) {
    return type === 'multi';
}

// ==================== 初始化 ====================
document.addEventListener('DOMContentLoaded', async function() {
    initNavigation();
    if (!window.STATIC_MODE) initUpload();
    document.getElementById('edit-options').addEventListener('input', event => {
        const row = event.target.closest('.option-edit');
        const item = row && editOptionsState.find(option => option.key === row.dataset.key);
        if (item) item.value = event.target.value;
    });
    initWorkspaceControls();
    initPracticeWorkspace();
    document.querySelectorAll('[role="button"]').forEach(element => {
        element.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); element.click(); }
        });
    });


    await window.storageService.ready;
    await Promise.allSettled([loadStats(), loadBankChapters()]);

    if (!window.STATIC_MODE && !window.storageService.isLocalFile) {
        startHealthCheck();
    }

    // 设置初始页面属性
    document.body.setAttribute('data-page', currentPage);

    // 暴露函数到全局作用域（用于onclick调用）
    window.changeNavPage = changeNavPage;
    window.togglePanel = togglePanel;
});

// ==================== 面板折叠功能 ====================
function togglePanel(panelId, expanded) {
    const panel = document.getElementById(panelId);
    if (panel) {
        const open = expanded ?? panel.classList.contains('collapsed');
        panel.classList.toggle('collapsed', !open);
        panel.querySelector('button[aria-expanded]').setAttribute('aria-expanded', String(open));
    }
}

// ==================== 服务器健康检查 ====================
function startHealthCheck() {
    // 每3秒检查一次服务器状态
    healthCheckInterval = setInterval(checkServerHealth, 3000);
    // 立即检查一次
    checkServerHealth();
}

async function checkServerHealth() {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);
    try {
        const response = await fetch('/api/health', {signal: controller.signal});
        if (!response.ok) {
            handleServerOffline();
        } else if (!serverOnline) {
            serverOnline = true;
            hideServerError();
            showToast('服务器连接已恢复', 'success');
            reloadPageData(currentPage);
            resumePausedTimer();
        }
    } catch (error) {
        handleServerOffline();
    } finally {
        clearTimeout(timeoutId);
    }
}

// 重新加载页面数据，但保持进行中的练习会话不被重置
function reloadPageData(page) {
    if (page === 'practice') {
        const practiceArea = document.getElementById('practice-area');
        const practiceActive = sessionActive;
        if (practiceActive) {
            // 练习进行中：只刷新侧栏数据，不触碰答题区
            loadRankings();
            loadProgressList();
            return;
        }
    }

    switch(page) {
        case 'dashboard':
            loadStats();
            loadBankChapters();
            break;
        case 'manage':
            loadBanks();
            break;
        case 'wrongbook':
            loadWrongBanks();
            break;
        case 'practice':
            loadPracticeOptions();
            showPracticeSettings();
            loadRankings();
            loadProgressList();
            break;
    }
}

// 恢复因服务器离线而暂停的答题计时器
function resumePausedTimer() { resumePracticeSession(); }

function handleServerOffline() {
    if (serverOnline) {
        serverOnline = false;
        showServerError();
        showToast('服务器连接已断开，请检查后端服务是否运行', 'error');
        
        // 如果正在刷题，暂停计时器
        pausePracticeSession();
    }
}

function showServerError() {
    let errorBanner = document.getElementById('server-error-banner');
    if (!errorBanner) {
        errorBanner = document.createElement('div');
        errorBanner.id = 'server-error-banner';
        errorBanner.className = 'server-error-banner';
        errorBanner.innerHTML = `
            <i class="fas fa-exclamation-triangle"></i>
            <span>服务器连接已断开，请确保后端服务正在运行</span>
            <button onclick="checkServerHealth()" class="btn btn-small">重试连接</button>
        `;
        document.body.insertBefore(errorBanner, document.body.firstChild);
    }
    errorBanner.style.display = 'flex';
}

function hideServerError() {
    const errorBanner = document.getElementById('server-error-banner');
    if (errorBanner) {
        errorBanner.style.display = 'none';
    }
}

// ==================== 导航 ====================
function initNavigation() {
    const header = document.getElementById('topNav');
    const syncHeaderHeight = () => {
        document.documentElement.style.setProperty('--bar-height', header.getBoundingClientRect().height + 'px');
    };
    syncHeaderHeight();
    if (window.ResizeObserver) {
        new ResizeObserver(syncHeaderHeight).observe(header, {box: 'border-box'});
    } else {
        window.addEventListener('resize', syncHeaderHeight);
        document.fonts?.ready.then(syncHeaderHeight);
    }

    const menu = document.getElementById('site-menu');
    menu.addEventListener('click', toggleMobileMenu);
    window.matchMedia('(max-width: 768px)').addEventListener('change', closeMobileNav);
    document.querySelectorAll('.site-link').forEach(item => {
        item.addEventListener('click', function() {
            const page = this.dataset.page;
            switchPage(page);
            closeMobileNav();
        });
    });

    document.addEventListener('pointerdown', function(event) {
        if (window.innerWidth <= 768 && !event.target.closest('.site-nav, #site-menu')) closeMobileNav();
    });
    document.addEventListener('keydown', function(event) {
        if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') { closeMobileNav(); menu.focus(); }
    });
}

function setMobileNavOpen(open) {
    const nav = document.querySelector('.site-nav');
    const btn = document.getElementById('site-menu');
    if (!nav || !btn) return;
    const restoreFocus = !open && nav.contains(document.activeElement) && window.matchMedia('(max-width: 768px)').matches;
    nav.classList.toggle('is-open', open);
    btn.classList.toggle('is-active', open);
    btn.setAttribute('aria-expanded', String(open));
    if (restoreFocus) btn.focus({preventScroll: true});
    btn.querySelector('i').className = open ? 'fas fa-times' : 'fas fa-bars';
}
function closeMobileNav() { setMobileNavOpen(false); }

function switchPage(page, preset) {
    if (page === 'practice' && preset && sessionActive) {
        showConfirmModal('切换练习', '将结束当前练习并打开新的练习设置。已保存的手动存档会保留。', () => {
            discardActivePractice();
            switchPage(page, preset);
        }, {confirmText:'结束并切换'});
        return;
    }
    if (!document.getElementById(page + '-page')) return;
    if (currentPage === 'practice' && page !== 'practice') pausePracticeSession();
    closeQuestionNavigator();
    document.body.classList.remove('practice-focused', 'practice-configuring');
    document.documentElement.classList.remove('practice-focused');
    document.querySelectorAll('.site-link').forEach(item => {
        item.classList.toggle('active', item.dataset.page === page);
        if (item.dataset.page === page) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
    });
    
    // 切换页面
    document.querySelectorAll('.page').forEach(p => {
        p.classList.remove('active');
    });
    document.getElementById(`${page}-page`).classList.add('active');
    
    currentPage = page;
    closeMobileNav();
    window.scrollTo({top:0, behavior:'instant'});
    
    document.body.setAttribute('data-page', page);
    
    switch(page) {
        case 'dashboard':
            loadStats();
            loadBankChapters();
            break;
        case 'manage':
            loadBanks();
            break;
        case 'wrongbook':
            loadWrongBanks();
            break;
        case 'practice':
            if (sessionActive) {
                showActivePractice(); renderQuestion(); resumePracticeSession();
            } else { showPracticeSettings(); loadPracticeOptions(preset); }
            loadRankings();
            loadProgressList();
            break;
    }
}

// ==================== 统计数据 ====================
async function loadStats() {
    try {
        // 使用 StorageService 统一调用
        const data = await window.storageService.getStats();

        if (data.success) {
            const stats = data.stats;
            document.getElementById('total-banks').textContent = stats.total_banks;
            document.getElementById('total-questions').textContent = stats.total_questions;
            document.getElementById('single-count').textContent = stats.single_choice_count;
            document.getElementById('multi-count').textContent = stats.multi_choice_count;
            document.getElementById('judge-count').textContent = stats.judge_count || 0;
            const chart = document.querySelector('.type-chart');
            const total = stats.total_questions || 1;
            chart.style.setProperty('--single-end', (100 * stats.single_choice_count / total) + '%');
            chart.style.setProperty('--multi-end', (100 * (stats.single_choice_count + stats.multi_choice_count) / total) + '%');
            chart.classList.toggle('is-empty', !stats.total_questions);
        }
    } catch (error) {
        console.error('加载统计数据失败:', error);
    }
    loadWrongBookOverview();
}

async function loadWrongBookOverview() {
    try {
        const data = await window.storageService.getWrongbookStats();
        if (!data || !data.success) return;
        const bankStats = data.stats;
        const wbTotal = document.getElementById('wb-total');
        const wbBanks = document.getElementById('wb-banks');
        if (!wbTotal) return;
        let totalWrong = 0;
        let bankCount = 0;
        for (const bank in bankStats) {
            totalWrong += bankStats[bank].total || 0;
            bankCount++;
        }
        wbTotal.textContent = totalWrong;
        wbBanks.textContent = bankCount;
        document.getElementById('review-start').hidden = totalWrong === 0;
    } catch(e) {
        console.error('加载错题本概览失败:', e);
    }
}

// 首页和题库管理共用课程名称、学期和排序规则。
function bankPresentation(name, semester = '') {
    const match = name.match(/^(.+)_(\d{4}-\d{4})_([12])$/);
    const title = match ? match[1] : name;
    const term = match ? `${match[2]}学年 第${match[3]}学期` :
        (semester || '').trim().replace(/学年\s*第([一二12])学期/, (_, n) => '学年 第' + ({一: 1, 二: 2}[n] || n) + '学期');
    return {
        title: escapeHtml(title), term,
        badge: term ? `<span class="bank-term-tag">${escapeHtml(term)}</span>` : '',
        label: term ? title + ' · ' + term : title
    };
}

function sortedBanks(banks) {
    return banks.map(bank => ({...bank, ...bankPresentation(bank.name, bank.semester)}))
        .sort((a, b) => b.term.localeCompare(a.term) || a.name.localeCompare(b.name, 'zh-CN'));
}

function bindBankTermFilter(filter, banks, render) {
    const termOf = bank => bank.term || '未标注学期';
    const terms = [...new Set(banks.map(termOf))];
    const previous = filter.value;
    filter.replaceChildren(new Option('全部学期', ''), ...terms.map(term => new Option(term, term)));
    filter.hidden = terms.length < 2;
    if (!filter.hidden && terms.includes(previous)) filter.value = previous;

    function update() {
        render(filter.value ? banks.filter(bank => termOf(bank) === filter.value) : banks);
    }
    filter.onchange = update;
    update();
}

async function loadBankChapters() {
    const container = document.getElementById('bank-chapters-container');
    const filter = document.getElementById('bank-term');
    document.querySelector('#hero-start span').textContent = sessionActive ? '继续练习' : '开始刷题';
    try {
        const data = await window.storageService.getStatsByBank();
        if (!data.success) throw new Error(data.error);
        const banks = sortedBanks(Object.entries(data.stats).map(([name, stats]) => ({
            name, total: stats.total, chapters: Object.entries(stats.chapters)
        })));
        // 同一课程的不同学期共用书脊颜色，筛选时也保持一致。
        const covers = new Map();
        for (const {title} of banks) {
            if (!covers.has(title)) covers.set(title, covers.size % 5 + 1);
        }
        bindBankTermFilter(filter, banks, visible => {
            if (!visible.length) {
                container.innerHTML = emptyBankList();
                return;
            }
            container.innerHTML = visible.map(bank => `
                <article class="course-row" data-cover="${covers.get(bank.title)}">
                    <details>
                        <summary>
                            <span class="book-mark" aria-hidden="true"></span>
                            <span class="course-name"><span class="course-title">${bank.title}</span><small>${escapeHtml(bank.term)}</small></span>
                            <span class="course-total">${bank.total} 题</span>
                            <i class="fas fa-chevron-down" aria-hidden="true"></i>
                        </summary>
                        <div class="chapter-list">${bank.chapters.map(([chapter, count]) => `
                            <button type="button" class="chapter-item">
                                <span>${escapeHtml(chapter)}</span><span>${count} 题 <i class="fas fa-angle-right" aria-hidden="true"></i></span>
                            </button>`).join('')}
                        </div>
                    </details>
                    <button type="button" class="btn btn-secondary btn-small course-start" aria-label="练习${escapeHtml(bank.label)}">练习</button>
                </article>`).join('');
            // 直接绑定原始名称，避免将题库和章节名称拼进事件脚本。
            [...container.children].forEach((row, index) => {
                const bank = visible[index];
                const practice = (chapter = '') => switchPage('practice', {mode:'sequence', bank:bank.name, chapter});
                row.querySelector('.course-start').onclick = () => practice();
                row.querySelectorAll('.chapter-item').forEach((button, i) => {
                    button.onclick = () => practice(bank.chapters[i][0]);
                });
            });
        });
    } catch (error) {
        filter.hidden = true;
        container.innerHTML = '<p class="empty-state">题库读取失败，请刷新重试。</p>';
        console.error('加载题库章节失败:', error);
    }
}

// ==================== 题库管理 ====================
function emptyBankList() {
    return `
        <div class="empty-state">
            <i class="fas fa-inbox" aria-hidden="true"></i>
            <p>暂无题库</p>
            ${window.STATIC_MODE || !isLocalClient ? '' : `
                <button class="btn btn-primary import-btn" onclick="switchPage('import')">
                    <i class="fas fa-upload" aria-hidden="true"></i> 导入题库
                </button>`}
        </div>`;
}

async function loadBanks() {
    const filter = document.getElementById('manage-bank-term');
    const bankList = document.getElementById('bank-list');
    const summary = document.getElementById('bank-summary');
    showBankList();
    try {
        const data = await window.storageService.getBanks();
        if (!data.success) throw new Error(data.error);
        bindBankTermFilter(filter, sortedBanks(data.banks), visible => {
            const total = visible.reduce((sum, bank) => sum + bank.question_count, 0);
            summary.textContent = `${visible.length}个题库 · ${total}题`;
            if (!visible.length) {
                bankList.innerHTML = emptyBankList();
                return;
            }
            bankList.innerHTML = visible.map(bank => `
                <div class="bank-card">
                    <div class="bank-info">
                        <div class="bank-name">${bank.title}</div>
                        ${bank.badge}
                        <div class="bank-meta">
                            ${escapeHtml(bank.source_file)} <time>${escapeHtml(bank.import_time)} 导入</time>
                        </div>
                    </div>
                    <div class="bank-stats">
                        <span class="bank-count">${bank.question_count} 题</span>
                        <div class="bank-actions">
                            <button class="btn btn-secondary btn-small">
                                <i class="fas fa-eye"></i> 查看
                            </button>
                            ${window.STATIC_MODE ? '' : `<button class="btn btn-danger btn-small">
                                <i class="fas fa-trash"></i> 删除
                            </button>`}
                        </div>
                    </div>
                </div>
            `).join('');
            [...bankList.children].forEach((card, index) => {
                const bank = visible[index];
                const open = () => browseBank(bank.name, bank.label);
                card.querySelector('.bank-info').onclick = open;
                card.querySelector('.btn-secondary').onclick = open;
                const remove = card.querySelector('.btn-danger');
                if (remove) remove.onclick = () => confirmDeleteBank(bank.name);
            });
        });
    } catch (error) {
        filter.hidden = true;
        summary.textContent = '';
        bankList.innerHTML = '<p class="empty-state">题库读取失败，请刷新重试。</p>';
        console.error('加载题库列表失败:', error);
        showToast('加载题库列表失败', 'error');
    }
}

function showBankList() {
    document.getElementById('question-browser').hidden = true;
    document.getElementById('bank-catalog').hidden = false;
}

async function browseBank(bankName, label = bankPresentation(bankName).label) {
    currentBankName = bankName;
    document.getElementById('current-bank-name').textContent = label;
    document.getElementById('bank-catalog').hidden = true;
    document.getElementById('question-browser').hidden = false;
    window.scrollTo({top: 0, behavior: 'instant'});
    
    // 加载章节列表
    await loadChapters(bankName);
    
    // 加载题目
    await loadQuestions();
    
    // 绑定筛选事件
    document.getElementById('filter-type').onchange = loadQuestions;
    document.getElementById('filter-chapter').onchange = loadQuestions;
}

async function loadChapters(bankName) {
    try {
        const data = await window.storageService.getChapters(bankName);
        if (bankName !== currentBankName) return;
        
        const select = document.getElementById('filter-chapter');
        select.innerHTML = '<option value="">全部章节</option>';
        
            if (data.success && Array.isArray(data.chapters)) {
                data.chapters.forEach(chapter => {
                    select.innerHTML += `<option value="${escapeHtml(chapter)}">${escapeHtml(chapter)}</option>`;
                });
            } else {
                console.warn('loadPracticeChapters: 章节数据异常', data);
            }
    } catch (error) {
        console.error('加载章节列表失败:', error);
    }
}

async function loadQuestions() {
    const type = document.getElementById('filter-type').value;
    const chapter = document.getElementById('filter-chapter').value;
    
    try {
        let data;
        const filters = { bank: currentBankName };
        if (type) filters.type = type;
        if (chapter) filters.chapter = chapter;
        data = await window.storageService.getQuestions(filters);
        if (filters.bank !== currentBankName || type !== document.getElementById('filter-type').value ||
                chapter !== document.getElementById('filter-chapter').value) return;
        
        const questionList = document.getElementById('question-list');
        if (data.success) data.questions = paginateQuestions(data.questions || [], 'questions');
        
        if (data.success && data.questions.length > 0) {
            questionList.innerHTML = data.questions.map((q, index) => {
                const answerSet = new Set(q.answer || []);
                const optionEntries = Object.entries(q.options || {});
                const visibleOptions = isBackMode && !hasNoAnswer(q) && answerSet.size > 0
                    ? optionEntries.filter(([key]) => answerSet.has(key))
                    : optionEntries;
                const answerBlock = isBackMode && !hasNoAnswer(q) ? '' : `
                    <div class="question-answer">
                        <i class="fas fa-check-circle"></i> 正确答案：${escapeHtml(q.answer.join(''))}
                    </div>`;
                const actionBlock = isBackMode ? '' : `
                    <div class="question-actions">
                        <button class="btn btn-secondary btn-small" onclick="editQuestion('${escapeAttr(q.id)}')">
                            <i class="fas fa-edit"></i> 编辑
                        </button>
                        <button class="btn btn-danger btn-small" onclick="confirmDeleteQuestion('${escapeAttr(q.id)}')">
                            <i class="fas fa-trash"></i> 删除
                        </button>
                    </div>`;
                return `
                <div class="question-item ${getTypeClass(q.type)}">
                    <div class="question-header">
                        <span class="question-type ${getTypeClass(q.type)}">
                            ${getTypeLabel(q.type)}
                        </span>
                        <span class="question-id-badge" title="题目编号">#${escapeHtml(q.id)}</span>
                        <span class="question-chapter">${escapeHtml(q.chapter)}</span>
                    </div>
                    <div class="question-content">${listingState.questions.offset + index + 1}. ${escapeHtml(q.question)}</div>
                    <div class="question-options">
                        ${visibleOptions.map(([key, value]) => `
                            <div class="option-item">${escapeHtml(key)}. ${escapeHtml(value)}</div>
                        `).join('')}
                    </div>
                    ${answerBlock}
                    ${actionBlock}
                </div>`;
            }).join('');
        } else {
            questionList.innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-search"></i>
                    <p>没有找到符合条件的题目</p>
                </div>
            `;
        }
    } catch (error) {
        console.error('加载题目失败:', error);
        showToast('加载题目失败', 'error');
    }
}

function toggleBackMode(checked) {
    isBackMode = !!checked;
    loadQuestions();
}

function confirmDeleteBank(bankName) {
    if (window.STATIC_MODE) return;
    showConfirmModal(
        '删除题库',
        `确定要删除题库"${bankName}"吗？该操作不可恢复。`,
        async () => {
            try {
                const data = await window.storageService.deleteBank(bankName);
                
                if (data.success) {
                    showToast(data.message || '删除成功', 'success');
                    loadBanks();
                    loadStats();
                } else {
                    showToast(data.error || '删除失败', 'error');
                }
            } catch (error) {
                showToast('删除失败: ' + error.message, 'error');
            }
        }
    );
}

function confirmDeleteQuestion(questionId) {
    showConfirmModal(
        '删除题目',
        '确定要删除这道题目吗？该操作不可恢复。',
        async () => {
            try {
                const data = await window.storageService.deleteQuestion(questionId);
                
                if (data.success) {
                    showToast('题目已删除', 'success');
                    loadQuestions();
                    loadStats();
                } else {
                    showToast(data.error, 'error');
                }
            } catch (error) {
                showToast('删除失败: ' + error.message, 'error');
            }
        }
    );
}

async function editQuestion(questionId) {
    try {
        const data = await window.storageService.getQuestion(questionId);
        
        if (data.success) {
            const q = data.question;
            editingQuestionId = questionId;
            
            document.getElementById('edit-question').value = q.question;
            document.getElementById('edit-type').value = q.type;
            document.getElementById('edit-answer').value = q.answer.join('');

            // 初始化可编辑选项列表（至少提供 A-D）
            const baseKeys = ['A', 'B', 'C', 'D'];
            const keys = Array.from(new Set([...baseKeys, ...Object.keys(q.options || {})])).sort();
            editOptionsState = keys.map(k => ({ key: k, value: q.options[k] || '' }));
            renderEditOptions();
            
            document.getElementById('edit-modal').classList.add('show');
            openAccessibleDialog('edit-modal', '#edit-question');
        }
    } catch (error) {
        showToast('加载题目失败', 'error');
    }
}

function closeEditModal() {
    document.getElementById('edit-modal').classList.remove('show');
    closeAccessibleDialog('edit-modal');
    editingQuestionId = null;
    editOptionsState = [];
}

async function saveQuestion() {
    if (!editingQuestionId) return;
    
    const options = {};
    document.querySelectorAll('#edit-options .option-edit').forEach(row => {
        const key = row.dataset.key;
        const input = row.querySelector('input');
        if (!key || !input) return;
        const value = input.value.trim();
        if (value) {
            options[key] = value;
        }
    });
    
    const updateData = {
        question: document.getElementById('edit-question').value.trim(),
        type: document.getElementById('edit-type').value,
        options: options,
        answer: parseQuestionAnswer(document.getElementById('edit-answer').value, document.getElementById('edit-type').value === 'judge', true)
    };
    
    if (!updateData.question || !updateData.answer.length ||
        (updateData.type === 'single' && updateData.answer.length !== 1) ||
        (updateData.type !== 'judge' && (Object.keys(options).length < 2 || (!hasNoAnswer(updateData) && updateData.answer.some(a => !options[a])))) ||
        (updateData.type === 'judge' && !['对','错'].includes(updateData.answer[0]))) {
        showToast('请填写题干、完整选项和有效答案；判断题使用对/错', 'warning'); return;
    }
    if (updateData.type === 'judge') updateData.options = {};

    try {
        const data = await window.storageService.updateQuestion(editingQuestionId, updateData);

        if (data.success) {
            showToast('题目已更新', 'success');
            closeEditModal();
            loadQuestions();
        } else {
            showToast(data.error, 'error');
        }
    } catch (error) {
        showToast('保存失败: ' + error.message, 'error');
    }
}

// 渲染可编辑选项列表
function renderEditOptions() {
    const optionsDiv = document.getElementById('edit-options');
    if (!optionsDiv) return;
    optionsDiv.innerHTML = editOptionsState.map(item => `
        <div class="option-edit" data-key="${escapeHtml(item.key)}">
            <span>${escapeHtml(item.key)}.</span>
            <input type="text" id="edit-option-${escapeHtml(item.key)}" value="${escapeHtml(item.value || '')}" placeholder="选项${escapeHtml(item.key)}">
            <button class="btn btn-danger btn-small" type="button" onclick="removeEditOption('${escapeAttr(item.key)}')">删除</button>
        </div>
    `).join('');
}

// 添加新选项
function addEditOption() {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const existing = new Set(editOptionsState.map(o => o.key));
    const next = [...letters].find(ch => !existing.has(ch));
    if (!next) {
        showToast('选项已达到上限', 'warning');
        return;
    }
    editOptionsState.push({ key: next, value: '' });
    renderEditOptions();
}

// 删除选项，至少保留两个
function removeEditOption(key) {
    if (editOptionsState.length <= 2) {
        showToast('至少保留两个选项', 'warning');
        return;
    }
    editOptionsState = editOptionsState.filter(o => o.key !== key);
    renderEditOptions();
}

// ==================== 刷题功能 ====================
let practiceOptionsRevision = 0;
async function loadPracticeOptions(preset = {}) {
    const revision = ++practiceOptionsRevision;
    availabilityRevision++;
    availabilityReady = false;
    document.getElementById('start-practice-btn').disabled = true;
    try {
        const data = await window.storageService.getBanks();
        
        if (revision !== practiceOptionsRevision || sessionActive || currentPage !== 'practice') return;
        const select = document.getElementById('practice-bank');
        select.innerHTML = '<option value="">全部题库</option>';
        document.getElementById('practice-chapter').replaceChildren(new Option('全部章节', ''));
        
        if (data.success && Array.isArray(data.banks)) {
            data.banks.forEach(bank => {
                select.innerHTML += `<option value="${escapeHtml(bank.name)}">${escapeHtml(bankPresentation(bank.name, bank.semester).label)} (${bank.question_count}题)</option>`;
            });
        } else {
            throw new Error(data.error || '题库数据异常');
        }
        
        select.onchange = () => {
            loadPracticeChapters();
            refreshPracticeAvailability();
        };
        if (preset.mode) document.getElementById('practice-mode').value = preset.mode;
        if (preset.bank) {
            select.value = preset.bank;
            if (!select.value) showToast('该题库已变更，请重新选择。', 'warning');
            await loadPracticeChapters();
            if (revision !== practiceOptionsRevision || sessionActive || currentPage !== 'practice') return;
            if (select.value === preset.bank && preset.chapter) {
                const chapter = document.getElementById('practice-chapter');
                chapter.value = preset.chapter;
                if (!chapter.value) {
                    chapter.value = '';
                    showToast('该章节已变更，请重新选择。', 'warning');
                }
            }
        }
        onPracticeModeChange();
    } catch (error) {
        document.getElementById('quantity-feedback').textContent = '题库读取失败，请重新进入练习。';
        console.error('加载题库选项失败:', error);
    }
}

async function loadPracticeChapters() {
    const bank = document.getElementById('practice-bank').value;
    const select = document.getElementById('practice-chapter');
    select.innerHTML = '<option value="">全部章节</option>';
    
    if (bank) {
        try {
            const data = await window.storageService.getChapters(bank);
            
            if (data.success && document.getElementById('practice-bank').value === bank) {
                data.chapters.forEach(chapter => {
                    select.innerHTML += `<option value="${escapeHtml(chapter)}">${escapeHtml(chapter)}</option>`;
                });
            }
        } catch (error) {
            console.error('加载章节失败:', error);
        }
    }
    
    select.onchange = refreshPracticeAvailability;
    reconcileQuestionCounts();
}

function showPracticeSettings() {
    if (sessionActive) { showActivePractice(); resumePracticeSession(); return; }
    document.body.classList.remove('practice-focused');
    document.documentElement.classList.remove('practice-focused');
    document.body.classList.toggle('practice-configuring', currentPage === 'practice');
    updateDraftBanner();
    document.getElementById('practice-title').textContent = '刷题练习';
    document.getElementById('practice-title').dataset.heading = 'PRACTICE';
    document.getElementById('practice-settings').style.display = 'flex';
    document.getElementById('practice-area').style.display = 'none';
    document.getElementById('practice-result').style.display = 'none';
    document.getElementById('practice-header-info').style.display = 'none';
    document.getElementById('question-nav-panel').style.display = 'none';
    document.getElementById('practice-title').style.display = 'block';
    
    // 停止计时器
    if (practiceTimer) {
        clearInterval(practiceTimer);
        practiceTimer = null;
    }
    
    // 返回设置页时展开排行榜面板
    togglePanel('ranking-panel-wrapper', true);
}

async function startPractice(examMode = false) {
    if (!await prepareNewPractice(examMode ? 'exam' : 'random')) return;
    const bank = document.getElementById('practice-bank').value;
    const chapter = document.getElementById('practice-chapter')?.value || '';
    const singleCount = parseInt(document.getElementById('practice-single-count').value) || 0;
    const multiCount = parseInt(document.getElementById('practice-multi-count').value) || 0;
    const judgeCount = parseInt(document.getElementById('practice-judge-count').value) || 0;
    const enableTimer = document.getElementById('enable-timer').checked;
    const timeMinutes = parseInt(document.getElementById('practice-time').value) || 35;
    const shuffleOptionsEnabled = document.getElementById('shuffle-options')?.checked || false;
    
    if ([singleCount, multiCount, judgeCount].some(n => n < 0) || singleCount + multiCount + judgeCount === 0) {
        showToast('请至少设置一种题型的数量', 'warning');
        finishStartingPractice();
        return;
    }
    
    try {
        const filters = { single_count: singleCount, multi_count: multiCount, judge_count: judgeCount };
        if (bank) filters.bank = bank;
        if (chapter) filters.chapter = chapter;
        const data = await window.storageService.getPracticeRandom(filters);
        
        if (data.success && data.questions.length > 0) {
            practiceQuestions = data.questions.map(q => {
                if (shuffleOptionsEnabled && q.type !== 'judge') {
                    const shuffled = shuffleEntries(Object.entries(q.options || {}), q.answer);
                    return {
                        ...q,
                        shuffledOptions: shuffled.entries,
                        shuffledAnswer: shuffled.shuffledAnswer,
                        reverseAnswerMap: shuffled.reverseAnswerMap
                    };
                }
                return { ...q, shuffledOptions: null, shuffledAnswer: null, reverseAnswerMap: null };
            });
            lastPracticeSettings = { bank, chapter, singleCount, multiCount, judgeCount, enableTimer, timeMinutes, examMode, shuffleOptionsEnabled, mode: examMode ? 'exam' : 'random' };
            initPracticeSession(enableTimer, timeMinutes, examMode);
        } else {
            showToast('没有找到符合条件的题目，请调整设置', 'warning');
        }
    } catch (error) {
        showToast('加载题目失败: ' + error.message, 'error');
    } finally { finishStartingPractice(); }
}

// 用相同设置再来一次
async function restartWithSameSettings() {
    if (lastPracticeSettings) {
        document.getElementById('practice-bank').value = lastPracticeSettings.bank || '';
        await loadPracticeChapters();
        if (document.getElementById('practice-chapter')) {
            document.getElementById('practice-chapter').value = lastPracticeSettings.chapter || '';
        }
        if (lastPracticeSettings.mode !== 'sequence') {
            for (const type of ['single', 'multi', 'judge']) {
                const input = document.getElementById('practice-' + type + '-count');
                input.dataset.requestedCount = input.value = lastPracticeSettings[type + 'Count'] || 0;
            }
        }
        document.getElementById('shuffle-questions').checked = !!lastPracticeSettings.shuffleQuestions;
        document.getElementById('enable-timer').checked = lastPracticeSettings.enableTimer;
        document.getElementById('practice-time').value = lastPracticeSettings.timeMinutes || 30;
        if (document.getElementById('shuffle-options')) {
            document.getElementById('shuffle-options').checked = lastPracticeSettings.shuffleOptionsEnabled;
        }
        if (document.getElementById('practice-mode')) {
            document.getElementById('practice-mode').value = lastPracticeSettings.mode || 'random';
        }
        
        // 根据保存的模式启动
        const mode = lastPracticeSettings.mode || 'random';
        switch (mode) {
            case 'random':
                startPractice(false);
                break;
            case 'exam':
                startPractice(true);
                break;
            case 'sequence':
                startSequencePractice();
                break;
            case 'wrong':
                startWrongPractice();
                break;
            default:
                startPractice(lastPracticeSettings.examMode);
        }
    } else {
        showPracticeSettings();
    }
}

// 每页覆盖连续的题号，页内按题型分组。
function renderQuestionNav(page = Math.floor(currentQuestionIndex / NAV_PAGE_SIZE) + 1) {
    const total = practiceQuestions.length;
    const pages = Math.max(1, Math.ceil(total / NAV_PAGE_SIZE));
    navCurrentPage = Math.min(pages, Math.max(1, page));
    const start = (navCurrentPage - 1) * NAV_PAGE_SIZE;
    const items = practiceQuestions.slice(start, start + NAV_PAGE_SIZE);
    const select = document.getElementById('answer-card-page');
    if (select.options.length !== pages) {
        select.replaceChildren(...Array.from({length: pages}, (_, i) =>
            new Option(`第 ${i + 1} / ${pages} 页`, String(i + 1))));
    }
    select.value = String(navCurrentPage);
    const pager = document.getElementById('answer-card-pagination');
    pager.hidden = pages === 1;
    document.getElementById('answer-card-prev').disabled = navCurrentPage === 1;
    document.getElementById('answer-card-next').disabled = navCurrentPage === pages;
    document.getElementById('answer-card-range').textContent = total ? `第 ${start + 1}–${start + items.length} 题` : '';

    const sections = {single: [], multi: [], judge: []};
    items.forEach((q, offset) => {
        const index = start + offset;
        const result = questionResults[index];
        let status = result?.userAnswer?.length ? 'selected' : '';
        if (result?.answered) {
            status = 'answered';
            if (!isExamMode && result.isCorrect !== null) status += result.isCorrect ? ' correct' : ' wrong';
        }
        const current = index === currentQuestionIndex;
        const button = `<button type="button" class="nav-btn ${status}${current ? ' current' : ''}" ${current ? 'aria-current="step"' : ''} onclick="goToQuestion(${index})">${index + 1}</button>`;
        (sections[q.type] || sections.single).push(button);
    });
    document.getElementById('question-nav-grid').innerHTML = Object.entries(sections)
        .filter(([, buttons]) => buttons.length)
        .map(([type, buttons]) => `<section class="nav-section"><h3 class="nav-section-title">${getTypeLabel(type)}</h3><div class="nav-section-grid">${buttons.join('')}</div></section>`).join('');
    document.getElementById('answered-count').textContent = questionResults.filter(r => r.answered).length;
    document.getElementById('nav-total').textContent = total;
}

function changeNavPage(page) {
    renderQuestionNav(Number(page));
    document.querySelector('#question-nav-panel .panel-content').scrollTop = 0;
    if (document.activeElement === document.body || document.activeElement?.disabled) {
        document.getElementById('answer-card-page').focus({preventScroll: true});
    }
}

// 跳转到指定题目
function goToQuestion(index) {
    closeQuestionNavigator();
    if (index >= 0 && index < practiceQuestions.length) {
        currentQuestionIndex = index;
        renderQuestion();
        renderQuestionNav();
    }
}

function updateTimer() { tickPracticeClock(); }

function updateTimerDisplay() {
    const minutes = Math.floor(remainingTime / 60);
    const seconds = remainingTime % 60;
    const display = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    document.getElementById('timer-text').textContent = display;
    
    // 时间不足5分钟时变红
    const timerDisplay = document.getElementById('timer-display');
    if (remainingTime <= 300) {
        timerDisplay.classList.add('warning');
    } else {
        timerDisplay.classList.remove('warning');
    }
}

function renderQuestion() {
    const question = practiceQuestions[currentQuestionIndex];
    const result = questionResults[currentQuestionIndex];
    
    // 更新进度
    document.getElementById('current-index').textContent = currentQuestionIndex + 1;
    document.getElementById('total-count').textContent = practiceQuestions.length;
    document.getElementById('correct-num').textContent = correctCount;
    document.getElementById('wrong-num').textContent = wrongCount;
    
    // 渲染题目
    document.getElementById('question-type').textContent = getTypeLabel(question.type);
    document.getElementById('question-type').className = 'question-type ' + getTypeClass(question.type);
    document.getElementById('question-id').textContent = `#${question.id}`;
    document.getElementById('question-chapter').textContent = question.chapter;
    document.getElementById('question-chapter').title = question.chapter || '';
    
    // 设置题目内容，自适应文本大小
    const contentEl = document.getElementById('question-content');
    contentEl.textContent = question.question;

    
    // 渲染选项 — 判断题生成对/错选项
    const optionsList = document.getElementById('options-list');
    var optionEntries = question.shuffledOptions || Object.entries(question.options);
    if (question.type === 'judge') {
        optionEntries = [['对', '对'], ['错', '错']];
    }
    
    // 模拟考试模式：允许随时修改答案，不锁定
    if (hasNoAnswer(question)) {
        selectedAnswers = [];
        document.getElementById('question-type').textContent += ' · 答案：无（不计分）';
        optionsList.innerHTML = optionEntries.map(([key, value]) =>
            `<button type="button" class="option-btn" disabled><span class="option-key">${escapeHtml(key)}</span><span class="option-text">${escapeHtml(value)}</span></button>`
        ).join('');
        document.getElementById('answer-result').style.display = 'none';
        document.getElementById('submit-btn').style.display = 'none';
        const next = document.getElementById('next-btn');
        next.style.display = 'inline-flex';
        next.textContent = currentQuestionIndex < practiceQuestions.length - 1 ? '下一题' : (isExamMode ? '提交试卷' : '查看结果');
    } else if (isExamMode) {
        // 恢复已选答案
        selectedAnswers = result.answered ? [...result.userAnswer] : [];
        
        optionsList.innerHTML = optionEntries.map(([key, value]) => {
            const isSelected = selectedAnswers.includes(key) ? 'selected' : '';
            return `<button class="option-btn ${isSelected}" aria-pressed="${!!isSelected}" onclick="selectOption('${escapeAttr(key)}', ${isMultiSelect(question.type)})" data-key="${escapeHtml(key)}">
                <span class="option-key">${escapeHtml(key)}</span>
                <span class="option-text">${escapeHtml(value)}</span>
            </button>`;
        }).join('');
        
        document.getElementById('answer-result').style.display = 'none';
        document.getElementById('submit-btn').style.display = 'none'; // 模拟考试不需要提交按钮
        document.getElementById('next-btn').style.display = 'inline-flex';
        
        if (currentQuestionIndex === practiceQuestions.length - 1) {
            document.getElementById('next-btn').innerHTML = '提交试卷 <i class="fas fa-paper-plane"></i>';
        } else {
            document.getElementById('next-btn').innerHTML = '下一题 <i class="fas fa-arrow-right"></i>';
        }
    } else if (result.answered) {
        // 刷题模式已作答：显示完整结果
        optionsList.innerHTML = optionEntries.map(([key, value]) => {
            const isCorrect = result.correctAnswer.includes(key) ? 'correct' : '';
            const isWrong = result.userAnswer.includes(key) && !result.correctAnswer.includes(key) ? 'wrong' : '';
            const isSelected = result.userAnswer.includes(key) ? 'selected' : '';
            return `<button class="option-btn ${isCorrect} ${isWrong} ${isSelected} disabled" disabled aria-pressed="${!!isSelected}" data-key="${escapeHtml(key)}">
                <span class="option-key">${escapeHtml(key)}</span>
                <span class="option-text">${escapeHtml(value)}</span>
            </button>`;
        }).join('');
        
        // 隐藏结果提示框（只通过选项颜色表示正误）
        const resultDiv = document.getElementById('answer-result');
        resultDiv.style.display = 'none';
        
        // 已作答的题目隐藏提交按钮
        document.getElementById('submit-btn').style.display = 'none';
        document.getElementById('next-btn').style.display = 'inline-flex';
        
        // 更新下一题按钮文字
        if (currentQuestionIndex === practiceQuestions.length - 1) {
            document.getElementById('next-btn').innerHTML = '查看结果 <i class="fas fa-flag-checkered"></i>';
        } else {
            document.getElementById('next-btn').innerHTML = '下一题 <i class="fas fa-arrow-right"></i>';
        }
    } else {
        selectedAnswers = [...(result.userAnswer || [])];
        // 刷题模式未作答：正常渲染
        optionsList.innerHTML = optionEntries.map(([key, value]) => `
            <button class="option-btn ${selectedAnswers.includes(key) ? 'selected' : ''}" aria-pressed="${selectedAnswers.includes(key)}" onclick="selectOption('${escapeAttr(key)}', ${isMultiSelect(question.type)})" data-key="${escapeHtml(key)}">
                <span class="option-key">${escapeHtml(key)}</span>
                <span class="option-text">${escapeHtml(value)}</span>
            </button>
        `).join('');
        
        // 重置状态

        document.getElementById('answer-result').style.display = 'none';
        document.getElementById('submit-btn').style.display = 'inline-flex';
        document.getElementById('next-btn').style.display = 'none';
    }
    
    document.getElementById('prev-btn').disabled = currentQuestionIndex === 0;
    
    // 更新导航面板
    renderQuestionNav();
    onPracticeQuestionRendered();
}

function selectOption(key, isMulti) {
    if (practiceFinishing || practiceFinished) return;
    const btn = document.querySelector(`.option-btn[data-key="${CSS.escape(key)}"]`);
    
    if (btn.classList.contains('disabled')) return;
    
    if (isMulti) {
        // 多选题
        if (selectedAnswers.includes(key)) {
            selectedAnswers = selectedAnswers.filter(k => k !== key);
            btn.classList.remove('selected');
        } else {
            selectedAnswers.push(key);
            btn.classList.add('selected');
        }
    } else {
        // 单选题
        document.querySelectorAll('.option-btn').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        selectedAnswers = [key];
    }
    
    document.querySelectorAll('.option-btn').forEach(option => {
        option.setAttribute('aria-pressed', String(option.classList.contains('selected')));
    });
    // 模拟考试模式：自动保存选择的答案（不判分）
    if (isExamMode) {
        saveExamAnswer();
    } else { questionResults[currentQuestionIndex].userAnswer = [...selectedAnswers]; }
    writePracticeDraft();
}

// 模拟考试模式：仅保存答案，不判分
function saveExamAnswer() {
    if (!isExamMode) return;
    const question = practiceQuestions[currentQuestionIndex];
    // 使用打乱后的答案（如果有）
    const correctAnswer = question.shuffledAnswer || question.answer || [];
    questionResults[currentQuestionIndex] = {
        answered: selectedAnswers.length > 0,
        userAnswer: [...selectedAnswers],
        correctAnswer: correctAnswer,
        isCorrect: null  // 暂不判分
    };
    renderQuestionNav();
}

// 洗牌函数：只打乱选项内容，保持ABCD顺序不变，同时返回答案映射
function shuffleEntries(entries, originalAnswer) {
    const keys = entries.map(([key]) => key).sort();
    const shuffled = entries.map(entry => [...entry]);
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const answerMap = {}, reverseAnswerMap = {};
    const result = shuffled.map(([originalKey, value], index) => {
        answerMap[originalKey] = keys[index];
        reverseAnswerMap[keys[index]] = originalKey;
        return [keys[index], value];
    });
    return {entries: result, shuffledAnswer: (originalAnswer || []).map(key => answerMap[key] || key), reverseAnswerMap};
}

async function submitAnswer() {
    if (hasNoAnswer(practiceQuestions[currentQuestionIndex])) return;
    if (!isExamMode && questionResults[currentQuestionIndex]?.answered) return;
    if (selectedAnswers.length === 0) {
        showToast('请选择答案', 'warning');
        return;
    }
    
    const question = practiceQuestions[currentQuestionIndex];
    
    // 使用打乱后的答案（如果有），否则使用原始答案
    const correctAnswer = question.shuffledAnswer || question.answer || [];
    
    // 在前端判断答案是否正确
    const isCorrect = arraysEqual([...selectedAnswers].sort(), [...correctAnswer].sort());
    
    // 保存作答结果
    questionResults[currentQuestionIndex] = {
        answered: true,
        userAnswer: [...selectedAnswers],
        correctAnswer: correctAnswer,
        isCorrect: isCorrect
    };
    
    // 如果答错且非考试模式，添加到错题本（考试模式在calculateExamResults中统一添加）
    if (!isCorrect && !isExamMode) {
        addToWrongbook(question, selectedAnswers);
    }
    
    if (isExamMode) {
        // 模拟考试模式：不显示答案，只标记已答
        document.querySelectorAll('.option-btn').forEach(btn => {
            btn.classList.add('disabled');
        });
        
        // 更新导航
        renderQuestionNav();
        
        // 切换按钮
        document.getElementById('submit-btn').style.display = 'none';
        document.getElementById('next-btn').style.display = 'inline-flex';
        
        if (currentQuestionIndex === practiceQuestions.length - 1) {
            document.getElementById('next-btn').innerHTML = '提交试卷 <i class="fas fa-paper-plane"></i>';
        } else {
            document.getElementById('next-btn').innerHTML = '下一题 <i class="fas fa-arrow-right"></i>';
        }
    } else {
        // 刷题模式：显示答案
        document.querySelectorAll('.option-btn').forEach(btn => {
            btn.classList.add('disabled');
            btn.disabled = true;
            const key = btn.dataset.key;
            
            if (correctAnswer.includes(key)) {
                btn.classList.add('correct');
            } else if (selectedAnswers.includes(key)) {
                btn.classList.add('wrong');
            }
        });
        
        // 隐藏结果提示框（只通过选项颜色表示正误）
        const resultDiv = document.getElementById('answer-result');
        resultDiv.style.display = 'none';
        
        if (isCorrect) {
            correctCount++;
        } else {
            wrongCount++;
        }
        
        // 更新计数
        document.getElementById('correct-num').textContent = correctCount;
        document.getElementById('wrong-num').textContent = wrongCount;
        
        // 切换按钮
        document.getElementById('submit-btn').style.display = 'none';
        document.getElementById('next-btn').style.display = 'inline-flex';
        
        // 如果是最后一题
        if (currentQuestionIndex === practiceQuestions.length - 1) {
            document.getElementById('next-btn').innerHTML = '查看结果 <i class="fas fa-flag-checkered"></i>';
        }
    }
    renderQuestionNav();
    writePracticeDraft();
}

function prevQuestion() {
    if (currentQuestionIndex > 0) {
        currentQuestionIndex--;
        renderQuestion();
    }
}

function nextQuestion() {
    if (practiceFinishing || practiceFinished) return;
    if (currentQuestionIndex < practiceQuestions.length - 1) {
        currentQuestionIndex++;
        renderQuestion();
    } else {
        finishPractice();
    }
}

function finishPractice() {
    if (practiceFinished) return Promise.resolve();
    if (practiceFinishing) return practiceFinishing;
    pausePracticeSession();
    if (practiceTimer) { clearInterval(practiceTimer); practiceTimer = null; }
    practiceFinishing = (async () => {
        if (isExamMode) await calculateExamResults();
        showPracticeResult();
    })();
    return practiceFinishing;
}

// 计算模拟考试结果 - 最终判分
async function calculateExamResults() {
    correctCount = 0;
    wrongCount = 0;
    
    // 收集所有错题
    const wrongQuestions = [];
    
    questionResults.forEach((result, index) => {
        const question = practiceQuestions[index];
        if (hasNoAnswer(question)) return;
        // 使用打乱后的答案（如果有），否则使用原始答案
        const correctAnswer = question.shuffledAnswer || question.answer || [];
        
        if (result.answered && result.userAnswer.length > 0) {
            // 判断答案是否正确（复制后再排序，避免原地排序污染原数组）
            const isCorrect = arraysEqual([...result.userAnswer].sort(), [...correctAnswer].sort());
            result.isCorrect = isCorrect;
            result.correctAnswer = correctAnswer;
            
            if (isCorrect) {
                correctCount++;
            } else {
                wrongCount++;
                // 收集错题，稍后逐个添加
                wrongQuestions.push({ question, userAnswer: result.userAnswer });
            }
        } else {
            // 未答题算错
            result.isCorrect = false;
            result.correctAnswer = correctAnswer;
            wrongCount++;
        }
    });
    
    // 逐个添加错题到错题本，避免并发写入冲突
    for (const { question, userAnswer } of wrongQuestions) {
        await addToWrongbook(question, userAnswer);
    }
}

// 辅助函数：比较两个数组是否相等
function arraysEqual(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
}

function showPracticeResult() {
    if (practiceFinished) return;
    practiceFinished = true;
    sessionActive = false;
    document.body.classList.remove('practice-focused');
    document.documentElement.classList.remove('practice-focused');
    closeQuestionNavigator();
    clearPracticeDraft();
    const resultTitle = document.getElementById('practice-title');
    resultTitle.textContent = '练习结果';
    resultTitle.dataset.heading = 'RESULTS';
    resultTitle.style.display = 'block';
    window.scrollTo({top:0, behavior:'instant'});
    // 停止计时器
    if (practiceTimer) {
        clearInterval(practiceTimer);
        practiceTimer = null;
    }
    
    const totalTimeSpent = getPracticeElapsedSeconds();
    const minutes = Math.floor(totalTimeSpent / 60);
    const seconds = totalTimeSpent % 60;
    const timeDisplay = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    
    document.getElementById('practice-area').style.display = 'none';
    document.getElementById('practice-result').style.display = 'block';
    document.getElementById('practice-header-info').style.display = 'none';
    document.getElementById('question-nav-panel').style.display = 'none';
    
    const total = practiceQuestions.length;
    const scored = practiceQuestions.filter(q => !hasNoAnswer(q)).length;
    const rate = scored ? Math.round(correctCount / scored * 100) : 0;
    
    document.getElementById('result-total').textContent = total;
    document.getElementById('result-correct').textContent = correctCount;
    document.getElementById('result-wrong').textContent = wrongCount;
    document.getElementById('result-rate').textContent = scored ? rate + '%' : '—';
    document.getElementById('result-time').textContent = timeDisplay;
    
    // 完成后删除进度（如果有）
    if (currentProgressId) {
        deleteProgress(currentProgressId, true);
        currentProgressId = null;
    }
    
    // 重置已用时间
    
    // 渲染答题详情导航
    renderResultNav();
    // 默认显示第一题
    showResultQuestion(0);
    
    // 保存成绩到排名
    const playerName = document.getElementById('player-name')?.value?.trim() || '匿名';
    if (!scored) return;
    saveRanking({
        name: playerName,
        total: scored,
        correct: correctCount,
        wrong: wrongCount,
        accuracy: rate,
        time_spent: totalTimeSpent,
        time_display: timeDisplay
    });
}

// 渲染结果页题目导航
function renderResultNav() {
    const grid = document.getElementById('result-nav-grid');
    
    grid.innerHTML = practiceQuestions.map((q, i) => {
        const num = i + 1;
        const result = questionResults[i];
        const status = hasNoAnswer(q) ? '' : result.isCorrect ? 'correct' : 'wrong';
        return `<button class="result-nav-btn ${status}" onclick="showResultQuestion(${i})" data-index="${i}">${num}</button>`;
    }).join('');
}

// 显示结果页中某道题的详情
function showResultQuestion(index) {
    const question = practiceQuestions[index];
    const result = questionResults[index];
    const detailDiv = document.getElementById('result-question-detail');
    
    // 更新导航按钮高亮
    document.querySelectorAll('.result-nav-btn').forEach((btn, i) => {
        btn.classList.toggle('current', i === index);
    });
    
    const typeText = getTypeLabel(question.type);
    const statusClass = hasNoAnswer(question) ? '' : result.answered ? (result.isCorrect ? 'correct' : 'wrong') : 'wrong';
    const statusText = hasNoAnswer(question) ? '不计分' : result.answered ? (result.isCorrect ? '✓ 正确' : '✗ 错误') : '✗ 未作答';
    
    // 使用打乱后的选项顺序（如果有），保证与考试时一致
    const optionEntries = question.type === 'judge' ? [['对', '对'], ['错', '错']] : question.shuffledOptions || Object.entries(question.options);
    
    let optionsHtml = optionEntries.map(([key, value]) => {
        const classes = [];
        const isUserSelected = result.userAnswer.includes(key);
        const isCorrectAnswer = (result.answered ? result.correctAnswer : question.shuffledAnswer || question.answer).includes(key);
        
        if (isCorrectAnswer) {
            classes.push('correct-answer');
        }
        if (isUserSelected && !isCorrectAnswer) {
            classes.push('wrong-answer');
        }
        if (isUserSelected) {
            classes.push('user-selected');
        }
        
        return `<div class="result-option ${classes.join(' ')}">
            <span class="result-option-key">${escapeHtml(key)}</span>
            <span class="result-option-text">${escapeHtml(value)}</span>
        </div>`;
    }).join('');
    
    const userAnswerText = result.userAnswer.length > 0 ? result.userAnswer.join('') : '未作答';
    const correctAnswerText = (result.answered ? result.correctAnswer : question.shuffledAnswer || question.answer).join('');
    
    detailDiv.innerHTML = `
        <div class="result-question-header">
            <span class="question-type ${getTypeClass(question.type)}">${typeText}</span>
            <span class="result-question-status ${statusClass}">${statusText}</span>
            <span class="question-chapter">${escapeHtml(question.chapter)}</span>
        </div>
        <div class="result-question-content">${index + 1}. ${escapeHtml(question.question)}</div>
        <div class="result-options-list">${optionsHtml}</div>
        <div class="result-answer-info">
            <span class="your-answer"><i class="fas fa-user"></i> 你的答案：${escapeHtml(userAnswerText)}</span>
            <span class="correct-answer"><i class="fas fa-check"></i> 正确答案：${escapeHtml(correctAnswerText)}</span>
        </div>
    `;
}

// ==================== 本地缓存 ====================
function confirmClearCache() {
    const serverRecords = !window.STATIC_MODE && !window.storageService.isLocalFile && isLocalClient;
    const message = window.STATIC_MODE
        ? '将重新载入全部预置题库，恢复误删的题库和题目，覆盖本机题库修改及自建题库，并清除错题本、成绩、存档、草稿、昵称和偏好设置。'
        : serverRecords
        ? '清除当前浏览器的练习草稿和本地学习记录。服务器上的错题、排名和存档保留。'
        : '清除当前浏览器的错题本、成绩排名、练习存档、自动草稿和练习昵称。题库与主题设置保留。';
    showConfirmModal(window.STATIC_MODE ? '恢复静态站点初始状态' : '清空本地缓存', message + (sessionActive ? '当前练习也将结束。' : ''), async () => {
        try {
            const result = await window.storageService.clearAllCacheData();
            if (!result.success) throw new Error(result.error);
            discardActivePractice();
            if (window.STATIC_MODE) {
                window.location.reload();
                return;
            }
            document.getElementById('player-name').value = '';
            switchPage('dashboard');
            showToast('本地学习缓存已清空', 'success');
        } catch (error) {
            showToast('清空缓存失败：' + error.message, 'error');
        }
    }, {confirmText: window.STATIC_MODE ? '确认恢复' : '确认清空'});
}

// ==================== 工具函数 ====================
function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icons = {
        success: 'fas fa-check-circle',
        error: 'fas fa-times-circle',
        warning: 'fas fa-exclamation-circle'
    };
    
    toast.innerHTML = `
        <i class="${icons[type] || icons.success}"></i>
        <span>${escapeHtml(message)}</span>
    `;
    
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = 'slideIn 0.3s ease reverse';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function showConfirmModal(title, message, onConfirm, options = {}) {
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-message').textContent = message;
    document.getElementById('confirm-btn').textContent = options.confirmText || '确定';
    document.getElementById('confirm-cancel').textContent = options.cancelText || '取消';
    confirmCancelCallback = options.onCancel || null;
    document.getElementById('confirm-modal').classList.add('show');
    openAccessibleDialog('confirm-modal', '#confirm-cancel');
    document.getElementById('confirm-btn').onclick = () => { closeModal(false); onConfirm(); };
}
function closeModal(cancelled = true) {
    document.getElementById('confirm-modal').classList.remove('show');
    closeAccessibleDialog('confirm-modal');
    const callback = confirmCancelCallback; confirmCancelCallback = null;
    if (cancelled) callback?.();
}

// ==================== 排名系统 ====================
async function loadRankings() {
    try {
        const data = await window.storageService.getRankings();
        
        if (data && data.success) {
            renderRankings(data.rankings);
        }
    } catch (error) {
        console.error('加载排名失败:', error);
    }
}

function renderRankings(rankings) {
    const container = document.getElementById('ranking-list');
    if (!container) return;
    
    if (!rankings || rankings.length === 0) {
        container.innerHTML = '<div class="empty-ranking">暂无记录</div>';
        return;
    }
    
    // 按正确率和用时排序（正确率高优先，用时短次优先）
    rankings.sort((a, b) => {
        if (b.accuracy !== a.accuracy) {
            return b.accuracy - a.accuracy;
        }
        return a.time_spent - b.time_spent;
    });
    
    const html = rankings.slice(0, 20).map((item, index) => {
        const rankClass = index < 3 ? `top-${index + 1}` : '';
        const name = item.name || '匿名';
        const correct = item.correct || 0;
        const total = item.total || 0;
        const timeDisplay = item.time_display || '00:00';
        const accuracy = item.accuracy || 0;
        
        return `
            <div class="ranking-item ${rankClass}">
                <div class="ranking-rank">${index + 1}</div>
                <div class="ranking-info">
                    <span class="ranking-name">${escapeHtml(name)}</span>
                    <span class="ranking-meta">${escapeHtml(correct)}/${escapeHtml(total)} · ${escapeHtml(timeDisplay)}</span>
                </div>
                <div class="ranking-accuracy">${escapeHtml(accuracy)}%</div>
            </div>
        `;
    }).join('');
    
    container.innerHTML = html;
}

async function saveRanking(record) {
    try {
        const data = await window.storageService.saveRanking(record);
        
        if (data.success) {
            loadRankings();
        } else throw new Error(data.error || '写入失败');
    } catch (error) {
        showToast('成绩保存失败：' + error.message, 'error');
    }
}

async function clearRankings() {
    showConfirmModal(
        '清空排名',
        '确定要清空所有排名记录吗？此操作不可恢复。',
        async () => {
            try {
                const data = await window.storageService.clearRankings();
                
                if (data.success) {
                    showToast('排名已清空', 'success');
                    loadRankings();
                } else {
                    showToast('清空失败: ' + (data.error || data.message), 'error');
                }
            } catch (error) {
                showToast('清空失败: ' + error.message, 'error');
            }
        }
    );
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 转义用于内联 onclick 属性中的字符串（防止引号破坏属性与注入）
function escapeAttr(text) {
    const escaped = String(text).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r/g, '\\r').replace(/\n/g, '\\n');
    return escapeHtml(escaped);
}

// ==================== 做题模式切换 ====================
function onPracticeModeChange() {
    const mode = document.getElementById('practice-mode').value;
    
    const startBtn = document.getElementById('start-practice-btn');

    // 更新按钮文字
    const modeNames = {
        'random': '开始刷题',
        'exam': '开始考试',
        'sequence': '开始做题',
        'wrong': '开始练习'
    };
    startBtn.innerHTML = `<i class="fas fa-play"></i> ${modeNames[mode] || '开始'}`;
    
    refreshPracticeAvailability();

    var statsTitle = document.querySelector('#stats-preview h3');
    if (statsTitle) {
        statsTitle.textContent = mode === 'wrong' ? '错题统计' : '题库统计';
    }
}

// 根据模式开始练习
function startPracticeByMode() {
    const mode = document.getElementById('practice-mode').value;
    
    switch (mode) {
        case 'random':
            startPractice(false);
            break;
        case 'exam':
            startPractice(true);
            break;
        case 'sequence':
            startSequencePractice();
            break;
        case 'wrong':
            startWrongPractice();
            break;
        default:
            startPractice(false);
    }
}

// 顺序做题模式
async function startSequencePractice() {
    if (!await prepareNewPractice('sequence')) return;
    const bank = document.getElementById('practice-bank').value;
    const chapter = document.getElementById('practice-chapter')?.value || '';
    const shuffleQuestions = document.getElementById('shuffle-questions')?.checked || false;
    const shuffleOptionsEnabled = document.getElementById('shuffle-options')?.checked || false;
    const enableTimer = document.getElementById('enable-timer').checked;
    const timeMinutes = parseInt(document.getElementById('practice-time').value) || 30;
    
    if (!bank) {
        showToast('顺序做题模式请选择题库', 'warning');
        finishStartingPractice();
        return;
    }
    
    try {
        const filters = { bank };
        if (chapter) filters.chapter = chapter;
        if (shuffleQuestions) filters.shuffle = true;
        
        const data = await window.storageService.getPracticeSequence(filters);
        
        if (data.success && data.questions.length > 0) {
            practiceQuestions = data.questions.map(q => {
                if (shuffleOptionsEnabled && q.type !== 'judge') {
                    const shuffled = shuffleEntries(Object.entries(q.options || {}), q.answer);
                    return {
                        ...q,
                        shuffledOptions: shuffled.entries,
                        shuffledAnswer: shuffled.shuffledAnswer,
                        reverseAnswerMap: shuffled.reverseAnswerMap
                    };
                }
                return { ...q, shuffledOptions: null, shuffledAnswer: null, reverseAnswerMap: null };
            });
            
            lastPracticeSettings = { 
                bank, chapter, 
                singleCount: 0, multiCount: 0, 
                enableTimer, timeMinutes, 
                examMode: false, shuffleOptionsEnabled,
                mode: 'sequence', shuffleQuestions
            };
            
            initPracticeSession(enableTimer, timeMinutes, false);
        } else {
            showToast('没有找到符合条件的题目', 'warning');
        }
    } catch (error) {
        showToast('加载题目失败: ' + error.message, 'error');
    } finally { finishStartingPractice(); }
}

// 错题练习模式
async function startWrongPractice() {
    if (!await prepareNewPractice('wrong')) return;
    const bank = document.getElementById('practice-bank').value;
    const singleCount = parseInt(document.getElementById('practice-single-count').value) || 0;
    const multiCount = parseInt(document.getElementById('practice-multi-count').value) || 0;
    const judgeCount = parseInt(document.getElementById('practice-judge-count').value) || 0;
    const shuffleOptionsEnabled = document.getElementById('shuffle-options')?.checked || false;
    const enableTimer = document.getElementById('enable-timer').checked;
    const timeMinutes = parseInt(document.getElementById('practice-time').value) || 30;
    
    if ([singleCount, multiCount, judgeCount].some(n => n < 0) || singleCount + multiCount + judgeCount === 0) {
        showToast('请至少设置一种题型的数量', 'warning');
        finishStartingPractice();
        return;
    }
    
    try {
        const filters = { single_count: singleCount, multi_count: multiCount, judge_count: judgeCount };
        if (bank) filters.bank = bank;
        
        const data = await window.storageService.getPracticeWrong(filters);
        
        if (data.success && data.questions.length > 0) {
            practiceQuestions = data.questions.map(q => {
                if (shuffleOptionsEnabled && q.type !== 'judge') {
                    const shuffled = shuffleEntries(Object.entries(q.options || {}), q.answer);
                    return {
                        ...q,
                        shuffledOptions: shuffled.entries,
                        shuffledAnswer: shuffled.shuffledAnswer,
                        reverseAnswerMap: shuffled.reverseAnswerMap
                    };
                }
                return { ...q, shuffledOptions: null, shuffledAnswer: null, reverseAnswerMap: null };
            });
            
            lastPracticeSettings = { 
                bank, chapter: '', 
                singleCount, multiCount, judgeCount,
                enableTimer, timeMinutes, 
                examMode: false, shuffleOptionsEnabled,
                mode: 'wrong'
            };
            
            initPracticeSession(enableTimer, timeMinutes, false);
        } else {
            showToast('错题本中没有符合条件的题目', 'warning');
        }
    } catch (error) {
        showToast('加载错题失败: ' + error.message, 'error');
    } finally { finishStartingPractice(); }
}

// 初始化练习会话（公共逻辑）
function initPracticeSession(enableTimer, timeMinutes, examMode) {
    currentQuestionIndex = 0; correctCount = 0; wrongCount = 0; selectedAnswers = [];
    practiceFinishing = null; practiceFinished = false; isExamMode = examMode;
    currentPracticeMode = lastPracticeSettings.mode;
    navCurrentPage = 1; currentProgressId = null;
    questionResults = practiceQuestions.map(() => ({answered:false,userAnswer:[],correctAnswer:[],isCorrect:null}));
    const minutes = Math.max(1, Math.min(180, timeMinutes));
    lastPracticeSettings.timeMinutes = minutes;
    lastPracticeSettings.enableTimer = enableTimer;
    remainingTime = enableTimer ? minutes * 60 : 0;
    activatePracticeSession(enableTimer);
}

// ==================== 错题本功能 ====================
async function loadWrongBanks() {
    try {
        const data = await window.storageService.getWrongbookStats();
        
        const bankList = document.getElementById('wrong-bank-list');
        
        if (data.success && Object.keys(data.stats).length > 0) {
            bankList.innerHTML = Object.entries(data.stats).map(([bankName, stats]) => `
                <div class="bank-card">
                    <div class="bank-info" onclick="browseWrongBank('${escapeAttr(bankName)}')">
                        <div class="bank-name">${bankPresentation(bankName).title}</div>
                        ${bankPresentation(bankName).badge}
                        <div class="bank-meta">
                            单选 ${stats.single} 题 · 多选 ${stats.multi} 题 · 判断 ${stats.judge || 0} 题
                        </div>
                    </div>
                    <div class="bank-stats">
                        <span class="bank-count wrong-count-badge">${stats.total} 道错题</span>
                        <div class="bank-actions">
                            <button class="btn btn-secondary btn-small" onclick="browseWrongBank('${escapeAttr(bankName)}')">
                                <i class="fas fa-eye"></i> 查看
                            </button>
                            <button class="btn btn-danger btn-small" onclick="confirmClearWrongBank('${escapeAttr(bankName)}')">
                                <i class="fas fa-trash"></i> 清空
                            </button>
                        </div>
                    </div>
                </div>
            `).join('');
        } else {
            bankList.innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-smile"></i>
                    <p>暂无错题</p>
                </div>
            `;
        }
        
        document.getElementById('wrong-question-browser').style.display = 'none';
        document.getElementById('wrong-bank-list').style.display = 'grid';
    } catch (error) {
        console.error('加载错题本失败:', error);
        showToast('加载错题本失败', 'error');
    }
}

function showWrongBankList() {
    document.getElementById('wrong-question-browser').style.display = 'none';
    document.getElementById('wrong-bank-list').style.display = 'grid';
}

async function browseWrongBank(bankName) {
    currentWrongBankName = bankName;
    document.getElementById('wrong-current-bank-name').textContent = bankPresentation(bankName).label + ' - 错题';
    document.getElementById('wrong-bank-list').style.display = 'none';
    document.getElementById('wrong-question-browser').style.display = 'block';
    
    await loadWrongQuestions(bankName);
}

async function loadWrongQuestions(bankName) {
    try {
        const data = await window.storageService.getWrongBook(bankName);
        if (bankName !== currentWrongBankName) return;
        
        const questionList = document.getElementById('wrong-question-list');
        
        const list = data.success ? paginateQuestions(data.wrong_questions || data.questions || [], 'wrong') : [];
        if (data.success && list && list.length > 0) {
            questionList.innerHTML = list.map((q, index) => `
                <div class="question-item ${getTypeClass(q.type)}">
                    <div class="question-header">
                        <span class="question-type ${getTypeClass(q.type)}">
                            ${getTypeLabel(q.type)}
                        </span>
                        <span class="question-id-badge" title="题目编号">#${escapeHtml(q.id)}</span>
                        <span class="question-chapter">${escapeHtml(q.chapter)}</span>
                        <span class="wrong-count-badge" style="margin-left: auto;">错${escapeHtml(q.wrong_count || 1)}次</span>
                    </div>
                    <div class="question-content">${listingState.wrong.offset + index + 1}. ${escapeHtml(q.question)}</div>
                    <div class="question-options">
                        ${Object.entries(q.options || {}).map(([key, value]) => {
                            const isCorrect = q.answer.includes(key) ? 'correct-answer' : '';
                            const isWrong = (q.last_wrong_answer || []).includes(key) && !q.answer.includes(key) ? 'wrong-answer' : '';
                            return `<div class="option-item ${isCorrect} ${isWrong}">${escapeHtml(key)}. ${escapeHtml(value)}</div>`;
                        }).join('')}
                    </div>
                    <div class="question-answer">
                        <i class="fas fa-check-circle"></i> 正确答案：${escapeHtml(q.answer.join(''))}
                        ${q.last_wrong_answer ? `<span style="margin-left:15px; color:var(--danger-color);"><i class="fas fa-times-circle"></i> 上次答案：${escapeHtml(q.last_wrong_answer.join(''))}</span>` : ''}
                    </div>
                    <div class="question-actions">
                        <button class="btn btn-success btn-small" onclick="removeFromWrongbook('${escapeAttr(q.id)}')">
                            <i class="fas fa-check"></i> 已掌握
                        </button>
                    </div>
                </div>
            `).join('');
        } else {
            questionList.innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-smile"></i>
                    <p>此题库暂无错题</p>
                </div>
            `;
        }
    } catch (error) {
        console.error('加载错题失败:', error);
        showToast('加载错题失败', 'error');
    }
}

async function removeFromWrongbook(questionId) {
    try {
        const data = await window.storageService.removeWrongQuestion(questionId);
        
        if (data.success) {
            showToast('已从错题本移除', 'success');
            // 如果在刷题模式中移除了错题，也要更新状态
            if (currentPage === 'practice' && practiceQuestions[currentQuestionIndex] && practiceQuestions[currentQuestionIndex].id === questionId) {
                // 可选：更新界面状态
            }
            // 如果在错题本页面，刷新列表
            if (currentPage === 'wrongbook') {
                loadWrongQuestions(currentWrongBankName);
            }
        } else {
            showToast(data.error || '删除失败', 'error');
        }
    } catch (error) {
        showToast('移除失败: ' + error.message, 'error');
    }
}

function confirmClearWrongBank(bankName) {
    showConfirmModal(
        '清空错题',
        `确定要清空"${bankName}"的所有错题吗？`,
        async () => {
            try {
                let data;
                const loaded = await window.storageService.getWrongBook(bankName);
                if (!loaded.success) throw new Error(loaded.error);
                for (const question of loaded.questions) {
                    const removed = await window.storageService.removeWrongQuestion(question.id);
                    if (!removed.success) throw new Error(removed.error);
                }
                data = {success:true, message:'此题库错题已清空'};

                if (data.success) {
                    showToast(data.message, 'success');
                    loadWrongBanks();
                } else {
                    showToast(data.error, 'error');
                }
            } catch (error) {
                showToast('清空失败: ' + error.message, 'error');
            }
        }
    );
}

function clearWrongQuestionsByBank() {
    if (currentWrongBankName) {
        confirmClearWrongBank(currentWrongBankName);
    }
}

// 添加错题到错题本
async function addToWrongbook(question, userAnswer) {
    try {
        // 如果有反向映射，将用户的随机选项答案转回原始选项
        let originalUserAnswer = userAnswer;
        if (question.reverseAnswerMap) {
            originalUserAnswer = userAnswer.map(ans => question.reverseAnswerMap[ans] || ans);
        }
        
        const saved = await window.storageService.addWrongQuestion({
            questionId: question.id,
            question_id: question.id,
            bank: question.bank,
            user_answer: originalUserAnswer,
            question: question
        });
        if (!saved.success) throw new Error(saved.error || '写入失败');
    } catch (error) {
        showToast('错题保存失败：' + error.message, 'error');
    }
}

// ==================== 进度保存功能 ====================
async function loadProgressList() {
    try {
        const data = await window.storageService.getProgressList();
        
        const container = document.getElementById('progress-list');
        if (!container) return;
        
        if (data.success && data.progress_list.length > 0) {
            container.innerHTML = data.progress_list.map(p => {
                const modeNames = {
                    'random': '随机刷题',
                    'exam': '模拟考试',
                    'sequence': '顺序做题',
                    'wrong': '错题练习'
                };
                return `
                    <div class="progress-item">
                        <button class="resume-progress" onclick="loadProgress('${escapeAttr(p.id)}')">
                            <span class="mode-name">${modeNames[p.mode] || '刷题'}</span>
                            <span class="progress-info">${escapeHtml(bankPresentation(p.bank || '全部').label)} · ${escapeHtml(p.current_index + 1)}/${escapeHtml(p.total)}题</span>
                        </button>
                        <div class="progress-actions">
                            <button class="btn btn-danger btn-small" aria-label="删除进度" onclick="deleteProgress('${escapeAttr(p.id)}')">
                                <i class="fas fa-trash"></i>
                            </button>
                        </div>
                    </div>
                `;
            }).join('');
        } else {
            container.innerHTML = '<div class="empty-progress">暂无保存的进度</div>';
        }
    } catch (error) {
        console.error('加载进度失败:', error);
    }
}

async function saveCurrentProgress() {
    if (!sessionActive) { showToast('当前没有进行中的练习', 'warning'); return; }
    try {
        const data = await window.storageService.saveProgress(snapshotPractice());
        if (!data.success) throw new Error(data.error || '保存失败');
        currentProgressId = data.id || data.progress?.id || currentProgressId;
        writePracticeDraft(); showToast('进度已保存', 'success'); loadProgressList();
    } catch(error) { showToast(error.message || '保存失败', 'error'); }
}

async function loadProgress(progressId) {
    try {
        const data = await window.storageService.getProgressById(progressId);
        if (!data.success || !data.progress) throw new Error(data.error || '存档不存在');
        if (!await confirmPracticeReplacement()) return;
        await restorePracticeSnapshot(data.progress, progressId);
    } catch(error) { showToast(error.message || '加载进度失败', 'error'); }
}

async function deleteProgress(progressId, silent = false) {
    try {
        const data = await window.storageService.deleteProgress(progressId);
        
        if (data.success) {
            if (!silent) {
                showToast('进度已删除', 'success');
            }
            loadProgressList();
        }
    } catch (error) {
        if (!silent) {
            showToast('删除失败: ' + error.message, 'error');
        }
    }
}

function toggleMobileMenu() {
    const nav = document.querySelector('.site-nav');
    setMobileNavOpen(!nav?.classList.contains('is-open'));
}
