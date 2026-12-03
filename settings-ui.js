/* Dice Weaver — Copyright (C) 2026 kdturtle — GPL-3.0, see LICENSE. */
/* Slim Extensions Manager launcher + full-width Roll Hub Settings panel
   (dependency-injected).
   createSettingsUI({ jquery, getSettings, saveSettingsDebounced, updateDirective,
   charKeyForName, getContext, performRoll, makeId, buildRollCard, getT, toastr?,
   onSettingsChanged?, getHealthState?, openHub? })

   v0.7.0: Full settings live inside Roll Hub's Settings tab (full width) with
   Simple / Advanced progressive disclosure. The Extensions Manager drawer is
   now a slim launcher card with Enable toggle, Health status pill, Test roll,
   and buttons to open Roll Hub / Settings. */
import { evalModifierFormula, isValidModifierFormula } from './dice.js';

const OPEN_GROUPS_KEY = 'diceweaver.settings.openGroups';
const DEFAULT_OPEN = ['rules', 'ai'];
const PREVIEW_STATS = [30, 50, 80];

export function createSettingsUI(deps) {
    const $ = deps.jquery;
    const getSettings = deps.getSettings;
    const saveSettingsDebounced = deps.saveSettingsDebounced;
    const updateDirective = deps.updateDirective;
    const charKeyForName = deps.charKeyForName;
    const getContext = deps.getContext;
    const performRoll = deps.performRoll;
    const makeId = deps.makeId;
    const buildRollCard = deps.buildRollCard;
    const getT = typeof deps.getT === 'function' ? deps.getT : null;
    const toastr = deps.toastr ?? globalThis.toastr;
    const onSettingsChanged = typeof deps.onSettingsChanged === 'function' ? deps.onSettingsChanged : () => {};
    const getHealthState = typeof deps.getHealthState === 'function' ? deps.getHealthState : () => ({ level: 'ok', shortLabel: 'Ready' });
    const openHub = typeof deps.openHub === 'function' ? deps.openHub : () => {};

    const t = (key, params) => {
        if (getT) return getT()(key, params);
        let value = String(key);
        if (params) for (const [name, replacement] of Object.entries(params)) value = value.replaceAll(`{${name}}`, String(replacement));
        return value;
    };

    function escapeHtml(value) {
        return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
    }

    function readOpenGroups() {
        try {
            const raw = globalThis.localStorage?.getItem(OPEN_GROUPS_KEY);
            const parsed = raw ? JSON.parse(raw) : null;
            return Array.isArray(parsed) ? parsed : DEFAULT_OPEN;
        } catch {
            return DEFAULT_OPEN;
        }
    }

    function writeOpenGroups(root) {
        try {
            const open = $(root).find('.dw-group[open]').map((_, node) => node.dataset.group).get();
            globalThis.localStorage?.setItem(OPEN_GROUPS_KEY, JSON.stringify(open));
        } catch {
            /* storage unavailable — groups just reset next load */
        }
    }

    function hasCharRules(name) {
        if (!name) return false;
        const chars = getSettings().characters ?? {};
        return Boolean(chars[charKeyForName(name)] || chars[name]);
    }

    function charOptionsHtml() {
        const characters = getContext().characters ?? [];
        return [`<option value="">${escapeHtml(t('charGlobal'))}</option>`]
            .concat(characters.map(entry => {
                const name = String(entry?.name ?? '');
                const mark = hasCharRules(name) ? ' ●' : '';
                return `<option value="${escapeHtml(name)}">${escapeHtml(name)}${mark}</option>`;
            }))
            .join('');
    }

    function refreshCharOptions() {
        const select = $('#dw_char_select');
        if (!select.length) return;
        const current = String(select.val() ?? '');
        select.empty().append(charOptionsHtml());
        if (current) select.val(current);
    }

    function triStateOptions(current) {
        return `
            <option value="" ${current == null ? 'selected' : ''}>${escapeHtml(t('inherit'))}</option>
            <option value="on" ${current === true ? 'selected' : ''}>${escapeHtml(t('on'))}</option>
            <option value="off" ${current === false ? 'selected' : ''}>${escapeHtml(t('off'))}</option>`;
    }

    function formulaPreviewText(formula) {
        if (!isValidModifierFormula(formula)) return { text: t('formulaInvalid'), invalid: true };
        const fmt = value => (value >= 0 ? `+${value}` : `−${Math.abs(value)}`);
        const [a, b, c] = PREVIEW_STATS;
        return {
            text: t('formulaPreview', {
                a, ma: fmt(evalModifierFormula(formula, a)),
                b, mb: fmt(evalModifierFormula(formula, b)),
                c, mc: fmt(evalModifierFormula(formula, c)),
            }),
            invalid: false,
        };
    }

    function renderFormulaPreview(root, inputSelector, previewSelector, fallbackFormula = null) {
        const $root = $(root);
        const raw = String($root.find(inputSelector).val() ?? '').trim();
        const formula = raw || fallbackFormula || '0';
        const { text, invalid } = formulaPreviewText(formula);
        $root.find(previewSelector).text(text).toggleClass('dw-invalid', invalid);
    }

    function group(id, title, body, openGroups) {
        return `
            <details class="dw-group" data-group="${id}" ${openGroups.includes(id) ? 'open' : ''}>
                <summary>${escapeHtml(title)}</summary>
                <div class="dw-group-body">${body}</div>
            </details>`;
    }

    function runTestRoll(previewTarget) {
        const settings = getSettings();
        const result = performRoll({
            statValue: 65,
            dc: settings.dc_default,
            rollType: 'd20',
            formula: settings.formula,
            crit20: settings.crit20,
            crit1: settings.crit1,
        });
        const roll = {
            id: makeId(),
            character: 'Alice',
            action: 'flip a heavy crate across the stone floor',
            note: 'heavy load',
            stat_label: 'STR 65',
            stat_value: 65,
            adv: '',
            dc: settings.dc_default,
            kind: 'check',
            roll_type: 'd20',
            formula_text: '',
            source: 'preview',
            ...result,
        };
        $(previewTarget).empty().append(buildRollCard(roll, { fresh: true }));
    }

    /* -----------------------------------------------------------------------
     * Slim Launcher Card (Extensions Manager sidebar)
     * --------------------------------------------------------------------- */

    function syncLauncher() {
        const $root = $('#diceweaver-settings');
        if (!$root.length) return;
        const settings = getSettings();
        const health = getHealthState();
        $root.find('#dw_launcher_enabled').prop('checked', Boolean(settings.enabled));
        const $pill = $root.find('#dw_launcher_health');
        if ($pill.length) {
            $pill
                .attr('title', t('healthDotTitle', { status: health.shortLabel }))
                .find('.dw-health-dot')
                .attr('class', `dw-health-dot dw-health-${health.level}`);
            $pill.find('.dw-launcher-health-text').text(health.shortLabel);
        }
    }

    function addSettingsUI() {
        const settings = getSettings();
        const health = getHealthState();
        const existing = $('#diceweaver-settings');
        const wasOpen = existing.length ? existing.find('.inline-drawer-content').is(':visible') : false;

        const html = `
        <div id="diceweaver-settings" class="extension_settings">
            <div class="inline-drawer">
                <div class="inline-drawer-toggle inline-drawer-header">
                    <b><i class="fa-solid fa-dice-d20 fa-fw" aria-hidden="true"></i> Dice Weaver</b>
                    <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
                </div>
                <div class="inline-drawer-content">
                    <div class="dw-launcher-card">
                        <p class="dw-launcher-desc">${escapeHtml(t('launcherDesc'))}</p>
                        <div class="dw-launcher-status-row">
                            <label class="checkbox_label dw-launcher-toggle">
                                <input id="dw_launcher_enabled" type="checkbox" ${settings.enabled ? 'checked' : ''}>
                                <span>${escapeHtml(t('settingsEnable'))}</span>
                            </label>
                            <button id="dw_launcher_health" class="dw-health-pill" type="button" title="${escapeHtml(t('healthDotTitle', { status: health.shortLabel }))}">
                                <span class="dw-health-dot dw-health-${escapeHtml(health.level)}" aria-hidden="true"></span>
                                <span class="dw-launcher-health-text">${escapeHtml(health.shortLabel)}</span>
                            </button>
                        </div>
                        <div class="dw-row dw-launcher-actions">
                            <button id="dw_open_hub" class="menu_button dw-hub-btn-primary" type="button"><i class="fa-solid fa-dice-d20"></i> ${escapeHtml(t('launcherOpenHub'))}</button>
                            <button id="dw_open_settings" class="menu_button" type="button"><i class="fa-solid fa-sliders"></i> ${escapeHtml(t('launcherOpenSettings'))}</button>
                            <button id="dw_launcher_preview_btn" class="menu_button" type="button"><i class="fa-solid fa-play"></i> ${escapeHtml(t('testRoll'))}</button>
                        </div>
                        <div id="dw_launcher_preview"></div>
                    </div>
                </div>
            </div>
        </div>`;

        if (existing.length) existing.replaceWith(html);
        else $('#extensions_settings2').append(html);

        if (wasOpen) {
            $('#diceweaver-settings .inline-drawer-content').show();
            $('#diceweaver-settings .inline-drawer-icon').removeClass('down').addClass('up');
        }

        $('#dw_launcher_enabled').on('change', function () {
            getSettings().enabled = Boolean($(this).prop('checked'));
            saveSettingsDebounced();
            updateDirective();
            syncLauncher();
            onSettingsChanged();
        });
        $('#dw_launcher_health').on('click', () => openHub({ tab: 'health' }));
        $('#dw_open_hub').on('click', () => openHub({ tab: 'rolls' }));
        $('#dw_open_settings').on('click', () => openHub({ tab: 'settings' }));
        $('#dw_launcher_preview_btn').on('click', () => runTestRoll('#dw_launcher_preview'));
    }

    /* -----------------------------------------------------------------------
     * Full Settings Panel (mounted inside Roll Hub's Settings tab)
     * --------------------------------------------------------------------- */

    function renderSettingsPanel(container, { onLanguageChange } = {}) {
        const $container = $(container);
        if (!$container.length) return;
        const settings = getSettings();
        const isAdvanced = settings.ui_mode === 'advanced';
        const ladder = settings.dc_ladder ?? {};
        const openGroups = readOpenGroups();
        const threshold = Number.isFinite(Number(settings.fc_miss_threshold)) ? Math.max(1, Math.floor(Number(settings.fc_miss_threshold))) : 3;

        const modeBarHtml = `
            <div class="dw-mode-bar">
                <span class="dw-mode-label">
                    <i class="fa-solid ${isAdvanced ? 'fa-sliders' : 'fa-wand-magic-sparkles'}" aria-hidden="true"></i>
                    ${escapeHtml(isAdvanced ? t('uiModeAdvanced') : t('uiModeSimple'))}
                </span>
                <button class="menu_button dw-mode-toggle-btn" type="button">
                    ${escapeHtml(isAdvanced ? t('uiModeSwitchSimple') : t('uiModeShowAdvanced'))}
                </button>
            </div>`;

        const howItWorksHtml = `
            <div class="dw-hub-card dw-how-it-works">
                <div class="dw-hub-section-title">${escapeHtml(t('howItWorksTitle'))}</div>
                <ol class="dw-how-steps">
                    <li>${escapeHtml(t('howItWorksStep1'))}</li>
                    <li>${escapeHtml(t('howItWorksStep2'))}</li>
                    <li>${escapeHtml(t('howItWorksStep3'))}</li>
                </ol>
            </div>`;

        const coreHtml = `
            <div class="dw-hub-card dw-settings-core">
                <div class="dw-settings-top-row">
                    <label class="checkbox_label">
                        <input id="dw_enabled" type="checkbox" ${settings.enabled ? 'checked' : ''}>
                        <span>${escapeHtml(t('settingsEnable'))}</span>
                    </label>
                    <button id="dw_preview_btn" class="menu_button dw-hub-btn" type="button">
                        <i class="fa-solid fa-dice-d20"></i> ${escapeHtml(t('testRoll'))}
                    </button>
                </div>
                <div id="dw_preview"></div>

                <div class="dw-field">
                    <label for="dw_trigger">${escapeHtml(isAdvanced ? t('settingsTrigger') : t('settingsTriggerSimpleLabel'))}</label>
                    <div class="dw-trigger-input-row">
                        <input id="dw_trigger" class="text_pole" type="text" value="${escapeHtml(String(settings.trigger ?? ''))}" placeholder="!roll" spellcheck="false">
                        <button id="dw_trigger_preset_roll" class="menu_button dw-preset-chip" type="button">${escapeHtml(t('triggerPresetUse'))}</button>
                    </div>
                    <small class="dw-hint">${escapeHtml(isAdvanced ? t('settingsTriggerHint') : t('settingsTriggerSimpleHint'))}</small>
                </div>

                <div class="dw-field">
                    <label class="checkbox_label">
                        <input id="dw_feed" type="checkbox" ${settings.feed_results_to_ai ? 'checked' : ''}>
                        <span>${escapeHtml(t('feedGlobal'))}</span>
                    </label>
                    <small class="dw-hint">${escapeHtml(t('feedHint'))}</small>
                </div>

                <div class="dw-field dw-lang-field">
                    <label for="dw_lang">${escapeHtml(t('langLabel'))}</label>
                    <select id="dw_lang" class="text_pole">
                        <option value="en" ${settings.lang === 'en' ? 'selected' : ''}>English</option>
                        <option value="vi" ${settings.lang === 'vi' ? 'selected' : ''}>Tiếng Việt</option>
                        <option value="auto" ${settings.lang === 'auto' ? 'selected' : ''}>${escapeHtml(t('langAuto'))}</option>
                    </select>
                </div>
            </div>`;

        const rulesBody = `
            <label for="dw_formula">${t('settingsFormula')}</label>
            <input id="dw_formula" class="text_pole" type="text" value="${escapeHtml(settings.formula)}" spellcheck="false">
            <small id="dw_formula_preview" class="dw-hint dw-formula-preview"></small>
            <label for="dw_dc">${escapeHtml(t('settingsDc'))}</label>
            <input id="dw_dc" class="text_pole dw-number" type="number" min="0" max="99" step="1" value="${escapeHtml(settings.dc_default)}">
            <span class="dw-field-label">${escapeHtml(t('settingsLadder'))}</span>
            <div class="dw-ladder-row">
                ${['easy', 'normal', 'hard', 'extreme'].map(rung => `
                <label for="dw_ladder_${rung}">${escapeHtml(t(rung))}
                    <input id="dw_ladder_${rung}" class="text_pole" type="number" min="0" max="99" step="1" value="${escapeHtml(ladder[rung] ?? { easy: 5, normal: 10, hard: 15, extreme: 20 }[rung])}">
                </label>`).join('')}
            </div>
            <label class="checkbox_label">
                <input id="dw_crit20" type="checkbox" ${settings.crit20 ? 'checked' : ''}>
                <span>${escapeHtml(t('crit20'))}</span>
            </label>
            <label class="checkbox_label">
                <input id="dw_crit1" type="checkbox" ${settings.crit1 ? 'checked' : ''}>
                <span>${escapeHtml(t('crit1'))}</span>
            </label>`;

        const aiBody = `
            <label for="dw_mode">${escapeHtml(t('settingsMode'))}</label>
            <select id="dw_mode" class="text_pole">
                <option value="auto" ${settings.mode === 'auto' ? 'selected' : ''}>${escapeHtml(t('modeAuto'))}</option>
                <option value="fc_only" ${settings.mode === 'fc_only' ? 'selected' : ''}>${escapeHtml(t('modeFcOnly'))}</option>
                <option value="tag_only" ${settings.mode === 'tag_only' ? 'selected' : ''}>${escapeHtml(t('modeTagOnly'))}</option>
            </select>
            <label for="dw_trigger_formula">${escapeHtml(t('settingsTriggerFormula'))}</label>
            <input id="dw_trigger_formula" class="text_pole" type="text" value="${escapeHtml(String(settings.trigger_formula ?? ''))}" spellcheck="false">
            <small class="dw-hint">${escapeHtml(t('settingsTriggerFormulaHint'))}</small>
            <label class="checkbox_label">
                <input id="dw_fc_fallback" type="checkbox" ${settings.auto_fallback_to_tags !== false ? 'checked' : ''}>
                <span>${escapeHtml(t('fcFallback'))}</span>
            </label>
            <label for="dw_fc_threshold">${escapeHtml(t('fcThreshold'))}</label>
            <input id="dw_fc_threshold" class="text_pole dw-number" type="number" min="1" max="20" step="1" value="${threshold}">
            <small class="dw-hint">${escapeHtml(t('fcFallbackHint'))}</small>`;

        const charsBody = `
            <label for="dw_char_select">${escapeHtml(t('charSelect'))}<span id="dw_char_badge" class="dw-char-badge"></span></label>
            <select id="dw_char_select" class="text_pole">${charOptionsHtml()}</select>
            <div id="dw_char_fields" style="display: none;">
                <label for="dw_char_enabled">${escapeHtml(t('charEnabled'))}</label>
                <select id="dw_char_enabled" class="text_pole">${triStateOptions(undefined)}</select>
                <label for="dw_char_feed">${escapeHtml(t('charFeed'))}</label>
                <select id="dw_char_feed" class="text_pole">${triStateOptions(undefined)}</select>
                <label for="dw_char_formula">${t('charFormula')}</label>
                <input id="dw_char_formula" class="text_pole" type="text" spellcheck="false">
                <small id="dw_char_formula_preview" class="dw-hint dw-formula-preview"></small>
                <label for="dw_char_dc">${escapeHtml(t('charDc'))}</label>
                <input id="dw_char_dc" class="text_pole dw-number" type="number" min="0" max="99" step="1">
                <label for="dw_char_trigger">${escapeHtml(t('charTrigger'))}</label>
                <input id="dw_char_trigger" class="text_pole" type="text" spellcheck="false">
                <label for="dw_char_trigger_formula">${escapeHtml(t('charTriggerFormula'))}</label>
                <input id="dw_char_trigger_formula" class="text_pole" type="text" spellcheck="false">
                <label for="dw_char_crit20">${escapeHtml(t('crit20'))}</label>
                <select id="dw_char_crit20" class="text_pole">${triStateOptions(undefined)}</select>
                <label for="dw_char_crit1">${escapeHtml(t('crit1'))}</label>
                <select id="dw_char_crit1" class="text_pole">${triStateOptions(undefined)}</select>
                <div class="dw-row">
                    <button id="dw_char_save" class="menu_button" type="button"><i class="fa-solid fa-floppy-disk"></i> ${escapeHtml(t('charSave'))}</button>
                    <button id="dw_char_delete" class="menu_button" type="button"><i class="fa-solid fa-trash-can"></i> ${escapeHtml(t('charDelete'))}</button>
                </div>
            </div>`;

        const advancedHtml = isAdvanced
            ? `
                <div class="dw-advanced-groups">
                    ${group('rules', t('groupRules'), rulesBody, openGroups)}
                    ${group('ai', t('groupAi'), aiBody, openGroups)}
                    ${group('chars', t('groupChars'), charsBody, openGroups)}
                </div>`
            : '';

        $container.html(`<div class="dw-settings-panel">${modeBarHtml}${howItWorksHtml}${coreHtml}${advancedHtml}</div>`);

        const panel = $container.find('.dw-settings-panel');
        const changed = () => {
            saveSettingsDebounced();
            updateDirective();
            syncLauncher();
            onSettingsChanged();
        };

        panel.find('.dw-mode-toggle-btn').on('click', () => {
            getSettings().ui_mode = isAdvanced ? 'simple' : 'advanced';
            saveSettingsDebounced();
            renderSettingsPanel(container, { onLanguageChange });
            onSettingsChanged();
        });

        panel.find('#dw_enabled').on('change', function () {
            getSettings().enabled = Boolean($(this).prop('checked'));
            changed();
        });
        panel.find('#dw_preview_btn').on('click', () => runTestRoll(panel.find('#dw_preview')));
        panel.find('#dw_trigger').on('input', function () {
            getSettings().trigger = String($(this).val());
            changed();
        });
        panel.find('#dw_trigger_preset_roll').on('click', () => {
            getSettings().trigger = '!roll';
            panel.find('#dw_trigger').val('!roll');
            changed();
            toastr.success(t('triggerPresetSet', { trigger: '!roll' }), 'Dice Weaver');
        });
        panel.find('#dw_feed').on('change', function () {
            getSettings().feed_results_to_ai = Boolean($(this).prop('checked'));
            changed();
        });
        panel.find('#dw_lang').on('change', function () {
            getSettings().lang = String($(this).val());
            saveSettingsDebounced();
            addSettingsUI();
            if (typeof onLanguageChange === 'function') onLanguageChange();
            else renderSettingsPanel(container, { onLanguageChange });
            onSettingsChanged();
        });

        if (!isAdvanced) return;

        renderFormulaPreview(panel, '#dw_formula', '#dw_formula_preview');
        panel.find('.dw-group').on('toggle', () => writeOpenGroups(panel));

        panel.find('#dw_mode').on('change', function () {
            getSettings().mode = String($(this).val());
            changed();
        });
        panel.find('#dw_formula').on('input', function () {
            getSettings().formula = String($(this).val());
            renderFormulaPreview(panel, '#dw_formula', '#dw_formula_preview');
            saveSettingsDebounced();
        });
        panel.find('#dw_dc').on('input', function () {
            const raw = String($(this).val()).trim();
            if (!raw) return;
            const value = Number(raw);
            if (Number.isFinite(value)) {
                getSettings().dc_default = Math.max(0, Math.min(99, Math.round(value)));
                saveSettingsDebounced();
            }
        });
        for (const rung of ['easy', 'normal', 'hard', 'extreme']) {
            panel.find(`#dw_ladder_${rung}`).on('input', function () {
                const raw = String($(this).val()).trim();
                if (!raw) return;
                const value = Number(raw);
                if (!Number.isFinite(value)) return;
                const current = getSettings();
                current.dc_ladder = current.dc_ladder && typeof current.dc_ladder === 'object' ? current.dc_ladder : {};
                current.dc_ladder[rung] = Math.max(0, Math.min(99, Math.round(value)));
                saveSettingsDebounced();
            });
        }
        panel.find('#dw_trigger_formula').on('input', function () {
            getSettings().trigger_formula = String($(this).val());
            saveSettingsDebounced();
        });
        panel.find('#dw_crit20').on('change', function () {
            getSettings().crit20 = Boolean($(this).prop('checked'));
            saveSettingsDebounced();
        });
        panel.find('#dw_crit1').on('change', function () {
            getSettings().crit1 = Boolean($(this).prop('checked'));
            saveSettingsDebounced();
        });
        panel.find('#dw_fc_fallback').on('change', function () {
            getSettings().auto_fallback_to_tags = Boolean($(this).prop('checked'));
            changed();
        });
        panel.find('#dw_fc_threshold').on('input', function () {
            const value = Number(String($(this).val()).trim());
            if (!Number.isFinite(value) || value < 1) return;
            getSettings().fc_miss_threshold = Math.min(20, Math.floor(value));
            changed();
        });

        /* Per-character rules -------------------------------------------- */
        const updateCharBadge = () => {
            const name = String(panel.find('#dw_char_select').val() ?? '');
            panel.find('#dw_char_badge').text(hasCharRules(name) ? t('charHasRules') : '');
        };

        panel.find('#dw_char_select').on('focus', refreshCharOptions);
        panel.find('#dw_char_select').on('change', () => {
            const name = String(panel.find('#dw_char_select').val());
            panel.find('#dw_char_fields').toggle(Boolean(name));
            updateCharBadge();
            if (!name) return;
            const key = charKeyForName(name);
            const entry = getSettings().characters?.[key] ?? getSettings().characters?.[name] ?? {};
            panel.find('#dw_char_enabled').val(entry.enabled == null ? '' : entry.enabled ? 'on' : 'off');
            panel.find('#dw_char_feed').val(entry.feed_results_to_ai == null ? '' : entry.feed_results_to_ai ? 'on' : 'off');
            panel.find('#dw_char_formula').val(entry.formula ?? '').attr('placeholder', getSettings().formula);
            panel.find('#dw_char_dc').val(entry.dc_default ?? '').attr('placeholder', getSettings().dc_default);
            panel.find('#dw_char_trigger').val(entry.trigger ?? '');
            panel.find('#dw_char_trigger_formula').val(entry.trigger_formula ?? '');
            panel.find('#dw_char_crit20').val(entry.crit20 == null ? '' : entry.crit20 ? 'on' : 'off');
            panel.find('#dw_char_crit1').val(entry.crit1 == null ? '' : entry.crit1 ? 'on' : 'off');
            renderFormulaPreview(panel, '#dw_char_formula', '#dw_char_formula_preview', getSettings().formula);
        });
        panel.find('#dw_char_formula').on('input', () => renderFormulaPreview(panel, '#dw_char_formula', '#dw_char_formula_preview', getSettings().formula));
        panel.find('#dw_char_save').on('click', () => {
            const name = String(panel.find('#dw_char_select').val());
            if (!name) return;
            const currentSettings = getSettings();
            currentSettings.characters = currentSettings.characters ?? {};
            const key = charKeyForName(name);
            const previous = currentSettings.characters[key] ?? currentSettings.characters[name] ?? {};
            const entry = previous.dc_ladder ? { dc_ladder: previous.dc_ladder } : {};
            const formula = String(panel.find('#dw_char_formula').val()).trim();
            if (formula) entry.formula = formula;
            const dcRaw = String(panel.find('#dw_char_dc').val()).trim();
            if (dcRaw) {
                const dc = Number(dcRaw);
                if (Number.isFinite(dc)) entry.dc_default = Math.max(0, Math.min(99, Math.round(dc)));
            }
            const charEnabled = String(panel.find('#dw_char_enabled').val());
            if (charEnabled) entry.enabled = charEnabled === 'on';
            const charFeed = String(panel.find('#dw_char_feed').val());
            if (charFeed) entry.feed_results_to_ai = charFeed === 'on';
            entry.trigger = String(panel.find('#dw_char_trigger').val());
            entry.trigger_formula = String(panel.find('#dw_char_trigger_formula').val());
            const crit20 = String(panel.find('#dw_char_crit20').val());
            if (crit20) entry.crit20 = crit20 === 'on';
            const crit1 = String(panel.find('#dw_char_crit1').val());
            if (crit1) entry.crit1 = crit1 === 'on';
            if (key !== name) delete currentSettings.characters[name];
            currentSettings.characters[key] = entry;
            changed();
            refreshCharOptions();
            updateCharBadge();
            toastr.success(t('charSaved', { name }));
        });
        panel.find('#dw_char_delete').on('click', () => {
            const name = String(panel.find('#dw_char_select').val());
            if (!name) return;
            const currentSettings = getSettings();
            const key = charKeyForName(name);
            if (currentSettings.characters?.[key] || currentSettings.characters?.[name]) {
                delete currentSettings.characters[key];
                delete currentSettings.characters[name];
                changed();
                toastr.success(t('charDeleted', { name }));
            }
            refreshCharOptions();
            panel.find('#dw_char_select').trigger('change');
        });
    }

    return { addSettingsUI, syncLauncher, renderSettingsPanel, refreshCharOptions, escapeHtml };
}
