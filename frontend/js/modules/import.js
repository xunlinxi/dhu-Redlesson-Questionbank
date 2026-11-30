// ==================== 文件上传 ====================
function initUpload() {
    const uploadArea = document.getElementById('upload-area');
    const fileInput = document.getElementById('file-input');

    uploadArea.addEventListener('click', () => fileInput.click());

    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.classList.add('dragover');
    });

    uploadArea.addEventListener('dragleave', () => {
        uploadArea.classList.remove('dragover');
    });

    uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            handleFileSelect(files[0]);
        }
    });

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            handleFileSelect(e.target.files[0]);
        }
    });
}

let selectedImportFile = null;
let importInFlight = false;

function handleFileSelect(file) {
    if (importInFlight) return;
    const allowedTypes = ['.txt', '.doc', '.docx', '.pdf'];
    const ext = '.' + file.name.split('.').pop().toLowerCase();

    if (!allowedTypes.includes(ext)) {
        showToast('请选择 .txt、.doc、.docx 或 .pdf 格式的文件', 'error');
        return;
    }

    document.getElementById('file-name').textContent = file.name;
    document.getElementById('selected-file').style.display = 'flex';
    document.getElementById('import-btn').disabled = false;

    // 存储文件引用
    selectedImportFile = file;
}

function clearFile() {
    selectedImportFile = null;
    document.getElementById('file-input').value = '';
    document.getElementById('selected-file').style.display = 'none';
    document.getElementById('import-btn').disabled = true;
    document.getElementById('import-result').style.display = 'none';
}

async function importFile() {
    if (importInFlight) return;
    const file = selectedImportFile || document.getElementById('file-input').files[0];
    if (!file) {
        showToast('请先选择文件', 'error');
        return;
    }
    importInFlight = true;
    const bankName = document.getElementById('bank-name').value.trim();

    // 显示进度
    document.getElementById('import-progress').style.display = 'block';
    document.getElementById('import-result').style.display = 'none';
    document.getElementById('import-btn').disabled = true;

    try {
        let data;

        if (window.storageService.isLocalFile) {
            const questions = await window.questionParser.parseFile(file);
            const effectiveBankName = bankName || file.name.replace(/\.[^/.]+$/, '');
            const result = await window.storageService.importQuestions(effectiveBankName, questions);
            data = result.success
                ? {success: true, message: `成功导入 ${result.count} 道题目`, warnings: window.questionParser.warnings || []}
                : result;
        } else {
            const formData = new FormData();
            formData.append('file', file);
            if (bankName) {
                formData.append('bank_name', bankName);
            }

            const response = await fetch('/api/import', {
                method: 'POST',
                body: formData
            });

            data = await response.json();
        }

        document.getElementById('import-progress').style.display = 'none';
        const resultDiv = document.getElementById('import-result');
        resultDiv.style.display = 'block';

        if (data.success) {
            resultDiv.className = 'import-result success';
            resultDiv.textContent = data.message + (data.warnings?.length ? '\n跳过 ' + data.warnings.length + ' 道无法判分的题目：\n' + data.warnings.join('\n') : '');
            showToast(data.message, 'success');
            clearFile();
            resultDiv.style.display = 'block';
            document.getElementById('bank-name').value = '';
            loadStats();
        } else {
            resultDiv.className = 'import-result error';
            resultDiv.textContent = data.error;
            showToast(data.error, 'error');
        }
    } catch (error) {
        document.getElementById('import-progress').style.display = 'none';
        showToast('导入失败: ' + error.message, 'error');
    }

    importInFlight = false;
    document.getElementById('import-btn').disabled = !selectedImportFile && !document.getElementById('file-input').files.length;
}
