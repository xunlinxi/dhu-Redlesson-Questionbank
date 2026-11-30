function normalizeQuestionText(text) {
    return text.replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
}

function parseQuestionAnswer(text, judge = false, editing = false) {
    const value = normalizeQuestionText(text).replace(/[?？]/g, '').trim();
    if (/^(对|正确|√|✓|true)$/i.test(value) || (/^T$/i.test(value) && (judge || !editing))) return ['对'];
    if (/^(错|错误|×|✗|false)$/i.test(value) || (judge && /^F$/i.test(value))) return ['错'];
    const letters = editing ? /^[A-Z](?:[\s、,，;；]*[A-Z])*$/i : /^[A-H](?:[\s、,，;；]*[A-H])*$/i;
    return letters.test(value) ? [...new Set(value.toUpperCase().match(/[A-Z]/g))] : [];
}
