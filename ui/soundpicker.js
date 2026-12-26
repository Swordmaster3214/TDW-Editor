// Sound picker sidebar. Groups sounds by TDW's group field and supports
// searching by name, ID, tags, and source. Click = insert. Ctrl+click = chord.
// Right-click = preview. Touch screens pick between the three with buttons.

import * as App from '../app.js'
import { previewSound } from '../audio/engine.js'

// What a plain tap does: 'add', 'chord' or 'preview'
let tapMode = 'add'

export function init(container) {
    document.addEventListener('statechange', () => {
        if (!App.state.soundList.length || container.dataset.loaded === 'true') return
            container.dataset.loaded = 'true'
            render(container)
    })
}

function render(container) {
    container.innerHTML = ''

    const searchWrap = document.createElement('div')
    searchWrap.className = 'picker-search-wrap'

    const search = document.createElement('input')
    search.type        = 'search'
    search.placeholder = 'Search name, tag, source...'
    search.className   = 'picker-search'

    const hint = document.createElement('div')
    hint.className   = 'picker-search-hint'
    hint.textContent = 'Ctrl+click to add to chord · Right-click to preview'

    searchWrap.appendChild(search)
    searchWrap.appendChild(hint)
    searchWrap.appendChild(makeTapModes())
    container.appendChild(searchWrap)

    const listEl = document.createElement('div')
    listEl.className = 'picker-list'
    buildSoundList(App.state.soundList, listEl)
    container.appendChild(listEl)

    search.addEventListener('input', () => filterSounds(search.value.trim().toLowerCase(), listEl))
}

function makeTapModes() {
    const row = document.createElement('div')
    row.className = 'tap-modes'
    row.setAttribute('role', 'group')
    row.setAttribute('aria-label', 'What tapping a sound does')

    const btns = [['add', 'Add'], ['chord', 'Chord'], ['preview', 'Listen']].map(([mode, label]) => {
        const btn = document.createElement('button')
        btn.className   = 'tap-mode'
        btn.textContent = label
        btn.addEventListener('click', () => { tapMode = mode; update() })
        row.appendChild(btn)
        return { btn, mode }
    })

    const update = () => {
        // A chord needs a sound before the cursor to stack onto
        const before = App.activeTrack().slots[App.state.cursorPos - 1]
        const chordOk = !!before?.sounds.length
        if (tapMode === 'chord' && !chordOk) tapMode = 'add'
        for (const { btn, mode } of btns) {
            btn.classList.toggle('active', mode === tapMode)
            btn.setAttribute('aria-pressed', mode === tapMode)
            if (mode === 'chord') btn.disabled = !chordOk
        }
    }
    document.addEventListener('statechange', update)
    update()
    return row
}

function buildSoundList(sounds, listEl) {
    const groups = {}
    for (const s of sounds) {
        if (s.group) {
            if (!groups[s.group]) groups[s.group] = []
                groups[s.group].push(s)
        } else if (s.tags && s.tags.length) {
            for (const tag of s.tags) {
                const g = tag.charAt(0).toUpperCase() + tag.slice(1)
                if (!groups[g]) groups[g] = []
                    groups[g].push(s)
            }
        } else {
            if (!groups['Other']) groups['Other'] = []
                groups['Other'].push(s)
        }
    }

    for (const [groupName, items] of Object.entries(groups)) {
        const header = document.createElement('div')
        header.className   = 'picker-group-header'
        header.textContent = groupName
        listEl.appendChild(header)
        for (const s of items) listEl.appendChild(makeSoundEl(s))
    }
}

function makeSoundEl(sound) {
    const el = document.createElement('button')
    el.className = 'picker-sound'

    el.dataset.id     = sound.id
    el.dataset.name   = (sound.name   || sound.id).toLowerCase()
    el.dataset.tags   = (sound.tags   || []).join(' ').toLowerCase()
    el.dataset.source = (sound.source || '').toLowerCase()

    const tagStr = (sound.tags || []).join(', ')
    el.title = [
        sound.name,
        sound.source ? `Source: ${sound.source}` : '',
        tagStr       ? `Tags: ${tagStr}` : '',
        'Right-click to preview · Ctrl+click to add to chord',
    ].filter(Boolean).join('\n')

    const img = document.createElement('img')
    img.src       = sound.imageLink
    img.alt       = sound.name || sound.id
    img.className = 'picker-icon'
    img.loading   = 'lazy'

    const info = document.createElement('div')
    info.className = 'picker-info'

    const name = document.createElement('span')
    name.className   = 'picker-label'
    name.textContent = sound.name || sound.id

    const meta = document.createElement('span')
    meta.className   = 'picker-meta'
    meta.textContent = sound.source || ''

    info.appendChild(name)
    if (sound.source) info.appendChild(meta)

        el.appendChild(img)
        el.appendChild(info)

        el.addEventListener('click', e => {
            if (e.ctrlKey || e.metaKey) {
                App.addToChord(sound.tdwId)
            } else if (tapMode === 'preview') {
                previewSound(sound.id)
            } else if (tapMode === 'chord') {
                App.addToChord(sound.tdwId)
                previewSound(sound.id)
            } else {
                App.insertSound(sound.tdwId)
                previewSound(sound.id)
            }
            document.getElementById('seq-wrap').focus()
        })

        el.addEventListener('contextmenu', e => {
            e.preventDefault()
            previewSound(sound.id)
        })

        return el
}

function filterSounds(query, listEl) {
    if (!query) {
        listEl.querySelectorAll('.picker-sound, .picker-group-header')
        .forEach(el => el.style.display = '')
        return
    }

    const terms = query.split(/\s+/).filter(Boolean)
    const groupVisible = new Map()
    let currentHeader = null

    for (const el of listEl.children) {
        if (el.classList.contains('picker-group-header')) {
            currentHeader = el
            groupVisible.set(el, false)
        } else if (el.classList.contains('picker-sound')) {
            const matches = terms.every(term =>
            el.dataset.name.includes(term)   ||
            el.dataset.tags.includes(term)   ||
            el.dataset.source.includes(term) ||
            el.dataset.id.includes(term)
            )
            el.style.display = matches ? '' : 'none'
            if (matches && currentHeader) groupVisible.set(currentHeader, true)
        }
    }

    for (const [header, visible] of groupVisible) {
        header.style.display = visible ? '' : 'none'
    }
}
