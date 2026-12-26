// Touch controls and the phone layout: the edit bar under the tracks, the
// resizable sound sheet, the toolbar menu, and making room for the on-screen
// keyboard. Everything here goes through the same App functions as the mouse
// and keyboard, so both ways of editing behave the same.

import * as App from '../app.js'
import * as Pointer from './pointer.js'
import { previewSound } from '../audio/engine.js'
import { ACTION_BY_NAME } from '../model/controlslot.js'
import { compactUI, touchUI } from './device.js'

const $ = id => document.getElementById(id)

const REPEAT_DELAY_MS = 400   // hold a stepper this long before it repeats
const REPEAT_EVERY_MS = 90

let wrap      = null
let inspector = null

export function init(container) {
    wrap      = container
    inspector = $('inspector')
    initLayout()
    initMenu()
    initSheet()
    initKeyboardRoom()
    initEditBar()
    document.addEventListener('statechange', refresh)
    document.addEventListener('selectmodechange', refresh)
    refresh()
}

// -- Layout --

function initLayout() {
    const durGroup = $('durGroup')
    const durHome  = document.createComment('duration picker')
    durGroup.before(durHome)

    // On phones the note lengths live next to the sounds they apply to
    const place = () => {
        if (compactUI.matches) $('durDock').appendChild(durGroup)
        else durHome.after(durGroup)
    }
    compactUI.addEventListener('change', place)
    place()

    // Phones do not know our file extensions and gray the files out, so let
    // them pick anything. The loaders already complain about bad files.
    if (window.matchMedia('(pointer: coarse)').matches) {
        $('fileLoad').removeAttribute('accept')
        $('fileImportTDW').removeAttribute('accept')
    }
}

function initMenu() {
    const toolbar = $('toolbar')
    const btn     = $('btnMenu')
    const setOpen = open => {
        toolbar.classList.toggle('menu-open', open)
        btn.setAttribute('aria-expanded', open)
    }
    btn.addEventListener('click', () => setOpen(!toolbar.classList.contains('menu-open')))
    $('toolbarMenu').addEventListener('click', e => {
        if (e.target.closest('button')) setOpen(false)
    })
    document.addEventListener('pointerdown', e => {
        if (!e.target.closest('#toolbarMenu, #btnMenu')) setOpen(false)
    })
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') setOpen(false)
    })
}

// -- Sound sheet --

function initSheet() {
    const sidebar = $('sidebar')
    const handle  = $('sheetHandle')
    let drag = null

    const setCollapsed = on => {
        sidebar.classList.toggle('collapsed', on)
        handle.setAttribute('aria-expanded', !on)
    }

    handle.addEventListener('pointerdown', e => {
        drag = { y: e.clientY, height: sidebar.offsetHeight, moved: false }
        handle.setPointerCapture(e.pointerId)
    })
    handle.addEventListener('pointermove', e => {
        if (!drag) return
        const dy = drag.y - e.clientY
        if (!drag.moved && Math.abs(dy) < 6) return
        drag.moved = true
        const room   = $('main').clientHeight
        const height = Math.min(drag.height + dy, room * 0.75)
        setCollapsed(height < 120)
        if (height >= 120) sidebar.style.setProperty('--sheet-h', height + 'px')
    })
    handle.addEventListener('pointercancel', () => { drag = null })
    handle.addEventListener('click', () => {
        // The click that ends a resize should not also toggle the sheet
        if (!drag?.moved) setCollapsed(!sidebar.classList.contains('collapsed'))
        drag = null
    })

    $('sidebar-tabs').addEventListener('click', () => setCollapsed(false))
}

// -- On-screen keyboard --

function initKeyboardRoom() {
    // Safari lays the keyboard over the page instead of shrinking it, so
    // follow the visible area ourselves. Skipped while pinch zoomed.
    const vv = window.visualViewport
    const fit = () => {
        const covered = vv.scale < 1.05 && window.innerHeight - vv.height > 80
        document.body.style.height = covered && touchUI.matches ? vv.height + 'px' : ''
        if (covered) window.scrollTo(0, 0)
    }
    vv?.addEventListener('resize', fit)

    // Give the space to whichever side is being typed in
    const update = () => {
        const el     = document.activeElement
        const typing = el?.matches('input:not([type=color])')
        document.body.classList.toggle('typing-sheet',  !!typing && !!el.closest('#sidebar'))
        document.body.classList.toggle('typing-editor', !!typing && !!el.closest('#editor-area'))
    }
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', () => setTimeout(update))

    // Enter in the search box puts the keyboard away and shows the tracks again
    $('sidebar').addEventListener('keydown', e => {
        if (e.key === 'Enter' && e.target.matches('.picker-search')) e.target.blur()
    })

    // Losing focus on press would move the layout before the tap lands, so
    // hold on to it. The click handlers move focus themselves.
    for (const id of ['sidebar', 'editbar']) {
        $(id).addEventListener('mousedown', e => {
            if (touchUI.matches && !e.target.closest('input, #sheetHandle, #sidebar-tabs')) e.preventDefault()
        })
    }
}

// -- Edit bar --

function initEditBar() {
    const on = (id, fn) => $(id).addEventListener('click', () => {
        fn()
        wrap.focus({ preventScroll: true })
    })

    on('ebLeft',   () => App.moveCursor(-1))
    on('ebRight',  () => App.moveCursor(+1))
    on('ebRest',   () => App.insertRest())
    on('ebAll',    () => App.selectAll())
    on('btnUndo',  () => App.undo())
    on('btnRedo',  () => App.redo())
    on('ebDelete', () => {
        App.deleteBeforeCursor()
        Pointer.setSelectMode(false)
    })
    on('ebSelect', () => {
        // Start and finish with nothing picked
        App.setCursor(App.state.cursorPos)
        Pointer.setSelectMode(!Pointer.isSelectMode())
    })
    on('ebCopy', () => {
        App.copySelection()
        // Drop the selection, or the next sound tapped would replace it
        App.setCursor(App.state.selection.end + 1)
        Pointer.setSelectMode(false)
    })
    on('ebPaste', () => {
        App.pasteAtCursor()
        Pointer.setSelectMode(false)
    })
}

// The slot the steppers work on is the one just before the cursor, the same
// one the arrow keys change. In a chord it is the sound that was tapped.
function currentTarget() {
    const { cursorPos, selection, activeTrackIndex } = App.state
    const slotIndex = cursorPos - 1
    const slot = App.activeTrack().slots[slotIndex]
    if (!slot || selection || Pointer.isSelectMode()) return null
    const tap = Pointer.lastTap
    const tapped = tap && tap.trackIndex === activeTrackIndex && tap.slotIndex === slotIndex
    const soundIndex = tapped && slot.sounds[tap.soundIndex] ? tap.soundIndex : 0
    return { slot, slotIndex, soundIndex, sound: slot.sounds[soundIndex] }
}

let lastCursor = ''

function refresh() {
    const { selection, cursorPos, activeTrackIndex, undoStack, redoStack } = App.state
    const selecting = Pointer.isSelectMode()

    $('btnUndo').disabled  = !undoStack.length
    $('btnRedo').disabled  = !redoStack.length
    $('ebLeft').disabled   = cursorPos === 0
    $('ebRight').disabled  = cursorPos >= App.activeTrack().slots.length
    $('ebDelete').disabled = !selection && (selecting || cursorPos === 0)
    $('ebCopy').disabled   = !selection
    $('ebPaste').disabled  = !App.hasClipboard()
    $('ebRest').hidden     = selecting
    $('ebAll').hidden      = !selecting
    $('ebSelect').classList.toggle('active', selecting)
    $('ebSelect').setAttribute('aria-pressed', selecting)

    const target = currentTarget()
    markTarget(target)
    renderInspector(target)

    // Keep the cursor on screen, since the track area is small on a phone
    const cursorKey = `${activeTrackIndex}:${cursorPos}`
    if (cursorKey !== lastCursor && touchUI.matches && !selection) revealCursor()
    lastCursor = cursorKey
}

function markTarget(target) {
    if (!target) return
    const el = wrap.querySelector(`.track-lane.active [data-index="${target.slotIndex}"]`)
    el?.classList.add('edit-target')
    if (target.slot.sounds.length > 1) {
        el?.querySelectorAll('.seq-sound-wrap')[target.soundIndex]?.classList.add('edit-target-sound')
    }
}

function revealCursor() {
    const cursor = wrap.querySelector('.seq-cursor')
    if (!cursor) return
    const c = cursor.getBoundingClientRect()
    const w = wrap.getBoundingClientRect()
    if (c.top < w.top) wrap.scrollTop -= w.top - c.top + 12
    else if (c.bottom > w.bottom) wrap.scrollTop += c.bottom - w.bottom + 12
}

// -- Inspector: steppers for whatever the cursor is on --

let shownKey = null

function renderInspector(target) {
    const fields = target ? fieldsFor(target) : []

    if (!fields.length) {
        shownKey = null
        inspector.replaceChildren(makeHint(target))
        return
    }

    // Only rebuild when the kind of slot changes, so holding a stepper or
    // typing in its box survives the redraw that every edit causes
    const key = fields.map(f => f.label).join('|')
    if (key !== shownKey) {
        shownKey = key
        inspector.replaceChildren(...fields.map((f, i) => makeStepper(f, i)))
    }
    fields.forEach((f, i) => {
        const input = inspector.children[i].querySelector('input')
        input.value = f.value
    })
}

function makeHint(target) {
    const hint = document.createElement('span')
    hint.className = 'inspector-hint'
    const picked = App.state.selection?.indices.size ?? 0
    if (Pointer.isSelectMode()) {
        hint.textContent = picked ? `${picked} selected` : 'Tap boxes, or slide sideways across them'
    } else if (picked) {
        hint.textContent = `${picked} selected`
    } else if (target?.slot.isRest) {
        hint.textContent = `Rest, ${target.slot.duration} beat${target.slot.duration.equals({ numerator: 1, denominator: 1 }) ? '' : 's'}`
    } else if (target) {
        hint.textContent = ACTION_BY_NAME[target.slot.name]?.action ?? target.slot.name
    } else {
        hint.textContent = 'Tap a box to edit it, hold to move it'
    }
    return hint
}

function fieldsFor({ slot, slotIndex, soundIndex, sound }) {
    if (sound) {
        const edit = fn => delta => { fn(slotIndex, soundIndex, delta); hear(sound) }
        return [
            { label: 'Pitch',  value: sound.pitch,         step: 1, change: edit(App.adjustPitch) },
            { label: 'Volume', value: sound.volume ?? 100, step: 5, change: edit(App.adjustVolume) },
            { label: 'Pan',    value: sound.panning / 10,  step: 1, change: edit(App.adjustPanning) },
        ]
    }
    if (!slot.isControl || slot.value === null) return []

    const action = ACTION_BY_NAME[slot.name]
    const field  = (label, which) => ({
        label,
        value: slot[which],
        step:  App.controlSpec(slot, which)?.[2] ?? 1,
        text:  typeof slot[which] === 'string',
        set:   v => App.setControlValue(slotIndex, which, v),
    })
    if (slot.value2 === null) return [field(action?.action ?? slot.name, 'value')]
    return slot.name === 'bg'
        ? [field('Color', 'value'), field('Opacity', 'value2')]
        : [field('Pulses', 'value'), field('Strength', 'value2')]
}

function hear(sound) {
    previewSound(App.resolveAudioId(sound.id), {
        pitch:  sound.pitch,
        volume: sound.volume ?? 100,
        pan:    sound.panning,
    })
}

// Fields are looked up again on every use, since the cursor may have moved
// to another slot of the same kind since the stepper was built
function currentField(i) {
    const target = currentTarget()
    return target ? fieldsFor(target)[i] : null
}

function bump(i, dir) {
    const f = currentField(i)
    if (!f) return
    if (f.set) f.set(f.value + dir * f.step)
    else f.change(dir * f.step)
}

function commit(i, input) {
    const f = currentField(i)
    if (!f) return
    if (f.text) {
        f.set(input.value.trim())
    } else {
        const v = parseFloat(input.value)
        if (Number.isFinite(v) && v !== f.value) {
            if (f.set) f.set(v)
            else f.change(Math.round(v) - f.value)
        }
    }
    // Show what was really kept, in case it was out of range
    input.value = currentField(i)?.value ?? ''
}

function makeStepper(field, i) {
    const box = document.createElement('div')
    box.className = 'stepper'

    const label = document.createElement('label')
    const name  = document.createElement('span')
    name.textContent = field.label
    const input = document.createElement('input')
    input.type = field.text ? 'text' : 'number'
    input.step = 'any'
    input.addEventListener('change', () => commit(i, input))
    input.addEventListener('focus', () => input.select())
    input.addEventListener('keydown', e => {
        e.stopPropagation()
        if (e.key === 'Enter') wrap.focus({ preventScroll: true })
    })
    label.append(name, input)

    if (field.text) box.append(label)
    else box.append(makeStepBtn('\u2212', `Lower ${field.label}`, i, -1), label,
                    makeStepBtn('+', `Raise ${field.label}`, i, +1))
    return box
}

function makeStepBtn(text, label, i, dir) {
    const btn = document.createElement('button')
    btn.className   = 'step-btn'
    btn.textContent = text
    btn.setAttribute('aria-label', label)

    let timer = null
    const stop = () => { clearTimeout(timer); timer = null }
    const repeat = () => {
        // Rebuilt or removed mid-hold, so nobody is left to say stop
        if (!btn.isConnected) return stop()
        bump(i, dir)
        timer = setTimeout(repeat, REPEAT_EVERY_MS)
    }
    btn.addEventListener('pointerdown', e => {
        if (e.button !== 0) return
        btn.setPointerCapture(e.pointerId)
        stop()
        bump(i, dir)
        timer = setTimeout(repeat, REPEAT_DELAY_MS)
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(type, stop)
    btn.addEventListener('contextmenu', e => e.preventDefault())
    // Keyboard and screen reader presses arrive as a click with no pointer
    btn.addEventListener('click', e => { if (e.detail === 0) bump(i, dir) })
    return btn
}
