const BLUE = '#2958ce'
const TRACK = '#aebfe2'
const INSET = 5 // Half the native slider thumb, so the pointer matches the playhead.

function clock(seconds) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

export function mountWave(root, onSeek) {
  const wrap = document.createElement('div')
  wrap.style.cssText = 'position:relative;width:100%;height:100%;direction:ltr'
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = 'display:block;width:100%;height:100%'
  const ctx = canvas.getContext('2d')

  // Keep the native slider for touch, mouse, keyboard and screen readers.
  const slider = document.createElement('input')
  slider.type = 'range'
  slider.dataset.waveSeek = ''
  slider.min = slider.value = '0'
  slider.step = '0.001'
  slider.disabled = true
  const style = document.createElement('style')
  style.textContent = `
    input[data-wave-seek] {
      position:absolute; inset:0; width:100%; height:100%; margin:0; padding:0;
      border:0; opacity:0; cursor:pointer; touch-action:pan-y;
      -webkit-appearance:none; appearance:none;
    }
    input[data-wave-seek]::-webkit-slider-thumb {
      -webkit-appearance:none; width:${2 * INSET}px; height:100%;
    }
    input[data-wave-seek]::-moz-range-thumb { width:${2 * INSET}px; border:0 }
    input[data-wave-seek]:focus-visible + canvas {
      outline:2px solid ${BLUE}; outline-offset:2px; border-radius:6px;
    }
    @media (forced-colors:active) {
      input[data-wave-seek] { opacity:1; appearance:auto }
      input[data-wave-seek]::-webkit-slider-thumb { -webkit-appearance:auto }
      input[data-wave-seek] + canvas { visibility:hidden }
    }
  `
  wrap.append(style, slider, canvas)
  root.replaceChildren(wrap)

  let samples = [], duration = 0, time = 0
  let width = 0, height = 0, dpr = 1, lastPixel = -1, bars

  function draw() {
    if (!bars) return
    const fraction = duration ? time / duration : 0
    const pixel = Math.round((INSET + fraction * (width - 2 * INSET)) * dpr)
    if (pixel === lastPixel) return
    lastPixel = pixel
    const x = pixel / dpr
    ctx.clearRect(0, 0, width, height)
    const tint = ctx.createLinearGradient(0, 0, width, 0)
    tint.addColorStop(x / width, BLUE)
    tint.addColorStop(x / width, TRACK)
    ctx.strokeStyle = tint
    ctx.stroke(bars)
    ctx.fillStyle = BLUE
    ctx.fillRect(x - 1, 5, 2, height - 8)
    ctx.beginPath()
    ctx.arc(x, 5, 4, 0, Math.PI * 2)
    ctx.fill()
  }

  function resize() {
    const box = canvas.getBoundingClientRect()
    width = box.width
    height = box.height
    bars = null
    if (width < 18 || height < 12) return
    dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    ctx.scale(dpr, dpr)
    const bar = width < 500 ? 3 : 4
    const stride = bar + 2
    const count = Math.floor((width - 2 * INSET) / stride)
    const left = Math.round((width - count * stride + 2) / 2)
    ctx.lineWidth = bar
    ctx.lineCap = 'round'
    bars = new Path2D()
    // At phone widths each bar covers several seconds. Use mean energy
    // so the silences between phrases remain visible at this scale.
    for (let i = 0; i < count; i++) {
      const start = Math.floor(i * samples.length / count)
      const end = Math.max(start + 1, Math.floor((i + 1) * samples.length / count))
      let total = 0
      for (let j = start; j < end; j++) total += samples[j] || 0
      const amplitude = Math.min(1, total / (end - start) * 1.8) ** 1.45
      const size = 5 + amplitude * Math.max(0, height - 23)
      const x = left + i * stride + bar / 2
      bars.moveTo(x, (height - size + bar) / 2)
      bars.lineTo(x, (height + size - bar) / 2)
    }
    lastPixel = -1
    draw()
  }

  function update(seconds) {
    time = Math.max(0, Math.min(duration, Number(seconds) || 0))
    slider.value = String(time)
    const text = clock(time) + ' / ' + clock(duration)
    if (slider.getAttribute('aria-valuetext') !== text) slider.setAttribute('aria-valuetext', text)
    draw()
  }

  function setData(peaks, length) {
    samples = peaks || []
    duration = Number.isFinite(length) && length > 0 ? length : 0
    slider.max = String(duration)
    slider.disabled = !duration
    time = 0
    resize()
    update(0)
  }

  function setLabel(label) {
    slider.setAttribute('aria-label', label || 'Audio')
  }

  slider.addEventListener('input', () => {
    update(slider.valueAsNumber)
    onSeek(time)
  })
  slider.addEventListener('keydown', event => {
    const step = event.shiftKey ? 10 : 1
    const delta = { ArrowLeft: -step, ArrowRight: step, ArrowDown: -step, ArrowUp: step,
      PageDown: -10, PageUp: 10 }[event.key]
    if (!delta || event.ctrlKey || event.altKey || event.metaKey) return
    event.preventDefault()
    update(time + delta)
    onSeek(time)
  })
  setLabel(root.getAttribute('aria-label'))
  new ResizeObserver(resize).observe(canvas)
  return { setData, update, setLabel }
}
