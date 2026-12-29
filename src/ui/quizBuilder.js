/** The quiz builder dialog: edit questions one at a time or as JSON. */
import { validateQuestions } from '../core/validate.js';
import { $, el, plural, toast } from './dom.js';
import { BLOCKS, icons } from './icons.js';

export function createQuizBuilder({ onSave }) {
    const dialog = $('builder-dialog');
    let draft = [];
    let editing = -1;

    $('answer-fields').append(...BLOCKS.map((block, i) => el('div', { class: 'answer-field' },
        el('label', { class: `token token-${block.key}`, title: `Mark answer ${i + 1} as correct` },
            el('input', { type: 'radio', name: 'correct', value: i, checked: i === 0, 'aria-label': `Answer ${i + 1} is correct` }),
            el('span', { html: block.svg })),
        el('input', { id: `q-answer-${i}`, class: 'input', maxlength: 150, placeholder: `Answer ${i + 1}`, 'aria-label': `Answer ${i + 1}`, autocomplete: 'off' }))));
    const answerInputs = BLOCKS.map((_, i) => $(`q-answer-${i}`));

    function formHasText() {
        return Boolean($('q-text').value.trim() || answerInputs.some(input => input.value.trim()));
    }

    function resetForm() {
        editing = -1;
        $('question-form').reset();
        $('form-title').textContent = 'Add a question';
        $('q-save').textContent = 'Add question';
        $('q-cancel').hidden = true;
        renderList();
    }

    function edit(index) {
        const question = draft[index];
        editing = index;
        $('q-text').value = question.text;
        answerInputs.forEach((input, i) => { input.value = question.answers[i]; });
        dialog.querySelector(`input[name="correct"][value="${question.correct}"]`).checked = true;
        $('form-title').textContent = `Edit question ${index + 1}`;
        $('q-save').textContent = 'Save question';
        $('q-cancel').hidden = false;
        renderList();
        $('q-text').focus();
    }

    function remove(index) {
        draft.splice(index, 1);
        if (editing === index) return resetForm();
        if (editing > index) {
            editing--;
            $('form-title').textContent = `Edit question ${editing + 1}`;
        }
        renderList();
    }

    function renderList() {
        $('draft-count').textContent = plural(draft.length, 'question');
        $('draft-list').replaceChildren(...draft.map((question, i) => el('li', { class: i === editing ? 'is-editing' : '' },
            el('button', { class: 'draft-text', type: 'button', onclick: () => edit(i) }, question.text),
            el('button', { class: 'icon-btn', type: 'button', 'aria-label': `Delete question ${i + 1}`, html: icons.trash, onclick: () => remove(i) }))));
    }

    /** Returns false when the form is incomplete. */
    function commitForm() {
        const result = validateQuestions([{
            text: $('q-text').value,
            answers: answerInputs.map(input => input.value),
            correct: Number(dialog.querySelector('input[name="correct"]:checked').value)
        }]);
        if (!result.ok) {
            toast('Fill in the question and all four answers.');
            return false;
        }
        if (editing >= 0) draft[editing] = result.questions[0];
        else draft.push(result.questions[0]);
        resetForm();
        return true;
    }

    $('question-form').addEventListener('submit', e => {
        e.preventDefault();
        if (commitForm()) $('q-text').focus();
    });
    $('q-cancel').addEventListener('click', resetForm);

    $('json-toggle').addEventListener('click', () => {
        const panel = $('json-panel');
        panel.hidden = !panel.hidden;
        $('json-toggle').setAttribute('aria-expanded', String(!panel.hidden));
        if (!panel.hidden) $('json-text').value = JSON.stringify(draft, null, 2);
    });
    $('json-import').addEventListener('click', () => {
        let parsed;
        try {
            parsed = JSON.parse($('json-text').value);
        } catch {
            return toast("That isn't valid JSON. Check for a missing comma or quote.");
        }
        const result = validateQuestions(parsed);
        if (!result.ok) return toast(result.error);
        draft = result.questions;
        resetForm();
        $('json-panel').hidden = true;
        $('json-toggle').setAttribute('aria-expanded', 'false');
        toast(`Imported ${plural(draft.length, 'question')}`, 'ok');
    });
    $('json-copy').addEventListener('click', async () => {
        const box = $('json-text');
        box.value = JSON.stringify(draft, null, 2);
        box.select();
        try {
            await navigator.clipboard.writeText(box.value);
            toast('Copied', 'ok', 2000);
        } catch {
            toast('Selected. Press Ctrl+C to copy.', 'info');
        }
    });

    $('save-quiz-btn').addEventListener('click', () => {
        // Text still sitting in the form belongs to the quiz too.
        if (formHasText() && !commitForm()) return;
        const result = validateQuestions(draft);
        if (!result.ok) return toast(draft.length ? result.error : 'Add at least one question first.');
        onSave({ title: $('quiz-title-input').value.trim() || 'Custom quiz', questions: result.questions });
        dialog.close();
    });

    return {
        open(quiz) {
            draft = structuredClone(quiz.questions);
            $('quiz-title-input').value = quiz.title;
            $('json-panel').hidden = true;
            $('json-toggle').setAttribute('aria-expanded', 'false');
            resetForm();
            dialog.showModal();
        }
    };
}
