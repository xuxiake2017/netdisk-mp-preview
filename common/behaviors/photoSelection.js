const MAX_BATCH_OPERATION_COUNT = 100
const PHOTO_DRAG_THRESHOLD = 8
const REVERSE_DIRECTION_RATIO = 1.5
const PHOTO_SCROLL_EDGE = 96
const PHOTO_SCROLL_INTERVAL = 32
const PHOTO_SCROLL_MAX_STEP = 22
const PHOTO_DRAG_VIBRATION_INTERVAL = 70

const getPhotoScrollStep = ({ viewport, lastTouch }) => {
  const edgeSize = Math.min(PHOTO_SCROLL_EDGE, (viewport.bottom - viewport.top) / 4)
  if (edgeSize <= 0) return 0
  const fromTop = lastTouch.clientY - viewport.top
  const fromBottom = viewport.bottom - lastTouch.clientY
  const distance = Math.min(fromTop, fromBottom)
  if (distance >= edgeSize) return 0
  const step = Math.ceil(PHOTO_SCROLL_MAX_STEP * (1 - Math.max(0, distance) / edgeSize))
  return fromTop < fromBottom ? -step : step
}

const toggleSelectedKey = (selectedKeys, key) => {
  if (selectedKeys.delete(key)) return true
  if (selectedKeys.size >= MAX_BATCH_OPERATION_COUNT) return false
  selectedKeys.add(key)
  return true
}

const getPhotoRows = tiles => {
  const rows = new Map()
  for (const tile of tiles) {
    if (!rows.has(tile.top)) rows.set(tile.top, { top: tile.top, bottom: tile.bottom, tiles: [] })
    rows.get(tile.top).tiles.push(tile)
  }
  for (const row of rows.values()) row.tiles.sort((a, b) => a.left - b.left)
  return [...rows.values()].sort((a, b) => a.top - b.top)
}

const getVerticalDragAction = (drag, dx, dy) => {
  if (Math.abs(dy) <= Math.abs(dx)) {
    drag.verticalTravel = 0
    return
  }
  if (!drag.verticalDirection) {
    drag.verticalTravel = (drag.verticalTravel || 0) + dy
    if (Math.abs(drag.verticalTravel) >= PHOTO_DRAG_THRESHOLD) {
      drag.verticalDirection = Math.sign(drag.verticalTravel)
    }
  }
  return drag.verticalDirection && Math.sign(dy) !== drag.verticalDirection ? 'deselect' : 'select'
}

const getRowSelectionHits = (drag, from, to, action) => {
  const dy = to.clientY - from.clientY
  if (!dy) return []
  const dx = to.clientX - from.clientX
  const rows = dy > 0 ? drag.rows : [...drag.rows].reverse()
  const hits = []
  let trimCurrentRow = drag.retractDistance >= PHOTO_DRAG_THRESHOLD
  let lastPointInRow
  for (const row of rows) {
    const entry = ((dy > 0 ? row.top : row.bottom) - from.clientY) / dy
    const exit = ((dy > 0 ? row.bottom : row.top) - from.clientY) / dy
    if (entry > 1 || exit < 0) continue
    lastPointInRow = Math.min(1, exit)
    if (row === drag.currentRow) continue

    const previousRow = drag.currentRow
    if (action && previousRow) {
      if (!drag.verticalDirection) drag.verticalDirection = Math.sign(dy)
      for (const tile of previousRow.tiles) {
        hits.push({ key: tile.key, entry: Math.max(0, entry), action })
      }

      if (action === 'select') {
        const fingerX = from.clientX + dx * lastPointInRow
        for (const tile of row.tiles) {
          if (tile.right < fingerX) {
            hits.push({ key: tile.key, entry: lastPointInRow, action })
          }
        }
      } else {
        trimCurrentRow = true
      }
    }
    drag.currentRow = row
  }
  if (trimCurrentRow && lastPointInRow !== undefined) {
    const fingerX = from.clientX + dx * lastPointInRow
    for (const tile of drag.currentRow.tiles) {
      if (tile.left > fingerX) {
        hits.push({ key: tile.key, entry: lastPointInRow, action })
      }
    }
  }
  return hits
}

// Find where the drag enters a tile, including tiles skipped between touch events.
const getTileCrossing = (from, to, tile) => {
  let entry = 0
  let exit = 1
  for (const [axis, min, max] of [['clientX', tile.left, tile.right], ['clientY', tile.top, tile.bottom]]) {
    const origin = from[axis]
    const distance = to[axis] - origin
    if (distance === 0) {
      if (origin < min || origin > max) return null
      continue
    }
    const first = (min - origin) / distance
    const last = (max - origin) / distance
    entry = Math.max(entry, Math.min(first, last))
    exit = Math.min(exit, Math.max(first, last))
    if (entry > exit) return null
  }
  return { entry, endsInside: exit === 1 }
}

const getTileTravel = (from, to, entry) => {
  const dx = to.clientX - from.clientX
  const dy = to.clientY - from.clientY
  const distance = Math.hypot(dx, dy)
  const directionX = dx / distance
  const directionY = dy / distance
  const furthest = to.clientX * directionX + to.clientY * directionY
  return {
    directionX,
    directionY,
    furthest,
    entryPosition: furthest - (1 - entry) * distance,
    entrySideways: to.clientX * directionY - to.clientY * directionX,
    turned: false,
  }
}

const hasReversedOnTile = (travel, point, endsInside) => {
  if (travel.turned) return false
  const position = point.clientX * travel.directionX + point.clientY * travel.directionY
  const backward = travel.furthest - position
  const sideways = Math.abs(point.clientX * travel.directionY - point.clientY * travel.directionX - travel.entrySideways)
  if (sideways >= PHOTO_DRAG_THRESHOLD && sideways >= backward) {
    travel.turned = true
    return false
  }
  if (backward > sideways * REVERSE_DIRECTION_RATIO
    && (backward >= PHOTO_DRAG_THRESHOLD || (!endsInside && position < travel.entryPosition))) return true
  travel.furthest = Math.max(travel.furthest, position)
  return false
}

const getHorizontalReturnKey = (drag, from, point, previousTileKey, currentTile, horizontal) => {
  const dx = point.clientX - from.clientX
  const travel = drag.horizontalTravel
  let returnKey
  if (travel) {
    const { tile, direction } = travel
    const y = point.clientY
    const leftRow = (currentTile && currentTile.top !== tile.top)
      || y < tile.top - PHOTO_DRAG_THRESHOLD || y > tile.bottom + PHOTO_DRAG_THRESHOLD
    if (leftRow) {
      drag.horizontalTravel = null
    } else {
      const x = point.clientX * direction
      const reachedPreviousTile = currentTile && (currentTile.left - tile.left) * direction < 0
      const movedBack = horizontal && dx * direction < 0 && y >= tile.top && y <= tile.bottom
        && travel.furthestX - x >= PHOTO_DRAG_THRESHOLD
      if (reachedPreviousTile || movedBack) {
        returnKey = tile.key
        drag.horizontalTravel = null
      } else {
        travel.furthestX = Math.max(travel.furthestX, x)
      }
    }
  }
  if (dx && currentTile && currentTile.key !== previousTileKey) {
    const enteredFromSameRow = from.clientY >= currentTile.top && from.clientY <= currentTile.bottom
    if (horizontal || enteredFromSameRow) {
      const direction = Math.sign(dx)
      drag.horizontalTravel = { tile: currentTile, direction, furthestX: point.clientX * direction }
    }
  }
  return returnKey
}

const getPhotoEventKey = ({ detail, currentTarget }) => {
  if (detail && detail.key != null) return detail.key
  return currentTarget.dataset.fileKey
}

export default Behavior({
  data: {
    selectionMode: false,
    selectedKeys: [],
    photoDragActive: false,
    photoDragScrollTop: 0,
  },
  lifetimes: {
    detached () {
      this.stopPhotoAutoScroll()
      this.photoTouch = null
    },
  },
  pageLifetimes: {
    hide () {
      this.cancelPhotoDrag()
    },
  },
  methods: {
    getPhotoTileSelector () {
      return '.photo-selection-grid >>> .gallery-item__img'
    },
    isPhotoSelectionBlocked () {
      return this.data.deleting || this.data.albumPickerShow
    },
    onPhotoTouchStart (e) {
      this.cancelPhotoDrag()
      if (e.touches.length === 1) {
        this.ignoredPhotoTap = null
        this.photoTouch = { point: e.touches[0] }
      }
    },
    onPhotoTileTouchStart (e) {
      if (this.photoTouch) this.photoTouch.key = getPhotoEventKey(e)
    },
    onImgLongPress (e) {
      if (this.data.photoDragActive || this.isPhotoSelectionBlocked()) return
      const key = getPhotoEventKey(e)
      this.ignoredPhotoTap = key
      const alreadySelected = this.data.selectedKeys.includes(key)
      const selectedOnLongPress = !alreadySelected && this.toggleImageSelection(key)

      const drag = this.photoTouch
      if (!drag) return
      drag.longPressKey = key
      this.startPhotoDrag(drag, key, !alreadySelected && !selectedOnLongPress)
    },
    startPhotoDrag (drag, currentTileKey = null, limitNotified = false) {
      drag.currentTileKey = currentTileKey
      drag.limitNotified = limitNotified
      drag.lastTouch = drag.point
      drag.pendingPoints = []
      drag.removedKeys = new Set()
      this.setData({ photoDragActive: true }, () => {
        this.refreshPhotoDragLayout(drag)
      })
    },
    refreshPhotoDragLayout (drag = this.photoTouch) {
      if (!drag || this.photoTouch !== drag || (!this.data.photoDragActive && !drag.ended)) return
      this.stopPhotoAutoScroll()
      const query = this.createSelectorQuery()
      drag.layoutQuery = query
      query.select('.photo-selection-scroll').fields({ rect: true, scrollOffset: true })
      query.select('.photo-selection-grid').boundingClientRect()
      query.selectAll(this.getPhotoTileSelector()).fields({ rect: true, dataset: true })
      query.exec(([viewport, grid, tiles]) => {
        if (this.photoTouch !== drag || drag.layoutQuery !== query) return
        drag.layoutQuery = null
        if (!viewport || !grid || !tiles) {
          this.cancelPhotoDrag()
          return
        }
        const initial = !drag.tiles
        const currentRowKey = drag.currentRow && drag.currentRow.tiles[0].key
        const measuredScrollTop = Number.isFinite(viewport.scrollTop) ? viewport.scrollTop : viewport.top - grid.top
        const scrollTop = Math.max(0, measuredScrollTop)
        drag.viewport = viewport
        drag.scrollTop = scrollTop
        drag.maxScrollTop = Math.max(0, Math.ceil(grid.bottom - viewport.bottom + scrollTop))
        // Keep tile and touch coordinates in the same space as the list scrolls.
        drag.tiles = tiles.map(tile => ({
          key: tile.dataset.fileKey,
          left: Math.max(tile.left, viewport.left),
          right: Math.min(tile.right, viewport.right),
          top: tile.top + scrollTop,
          bottom: tile.bottom + scrollTop,
        })).filter(tile => tile.left < tile.right && tile.top < tile.bottom)
        drag.rows = getPhotoRows(drag.tiles)
        drag.currentRow = drag.rows.find(row => row.tiles.some(tile => tile.key === currentRowKey))
        if (initial) {
          drag.point = this.getPhotoDragPoint(drag, drag.point)
          for (const point of drag.pendingPoints) {
            this.selectPhotosOnPath(drag, this.getPhotoDragPoint(drag, point))
          }
          drag.pendingPoints = []
        } else {
          this.selectPhotosOnPath(drag, this.getPhotoDragPoint(drag, drag.lastTouch))
        }
        if (drag.ended) {
          this.photoTouch = null
          return
        }
        if (this.data.photoDragScrollTop !== scrollTop) this.setData({ photoDragScrollTop: scrollTop })
        this.updatePhotoAutoScroll(drag)
      })
    },
    getPhotoDragPoint (drag, point) {
      const screenY = Math.max(drag.viewport.top, Math.min(drag.viewport.bottom, point.clientY))
      return { ...point, clientY: screenY + drag.scrollTop }
    },
    updatePhotoAutoScroll (drag) {
      if (drag.layoutQuery || !getPhotoScrollStep(drag)) {
        this.stopPhotoAutoScroll()
      } else if (!this.photoAutoScrollTimer) {
        this.photoAutoScrollTimer = setInterval(() => this.advancePhotoAutoScroll(drag), PHOTO_SCROLL_INTERVAL)
      }
    },
    advancePhotoAutoScroll (drag) {
      if (this.photoTouch !== drag || !this.data.photoDragActive) {
        this.stopPhotoAutoScroll()
        return
      }
      const step = getPhotoScrollStep(drag)
      const next = Math.max(0, Math.min(drag.maxScrollTop, Math.round(drag.scrollTop + step)))
      if (!step || Math.abs(next - drag.scrollTop) < 0.5) {
        this.stopPhotoAutoScroll()
        if (step > 0) this.onScrollToLower()
        return
      }
      if (next !== this.data.photoDragScrollTop) this.setData({ photoDragScrollTop: next })
    },
    stopPhotoAutoScroll () {
      if (!this.photoAutoScrollTimer) return
      clearInterval(this.photoAutoScrollTimer)
      this.photoAutoScrollTimer = null
    },
    onPhotoDragScroll (e) {
      const drag = this.photoTouch
      if (!drag || !drag.tiles || !this.data.photoDragActive) return
      const { scrollTop, scrollHeight } = e.detail
      if (Number.isFinite(scrollHeight)) {
        const maxScrollTop = Math.max(0, scrollHeight - (drag.viewport.bottom - drag.viewport.top))
        drag.maxScrollTop = Math.min(drag.maxScrollTop, maxScrollTop)
      }
      drag.scrollTop = Math.max(0, Math.min(drag.maxScrollTop, scrollTop))
      this.selectPhotosOnPath(drag, this.getPhotoDragPoint(drag, drag.lastTouch))
    },
    onPhotoTouchMove (e) {
      const drag = this.photoTouch
      if (!drag) return
      const point = e.touches.find(touch => touch.identifier === drag.point.identifier)
      if (!point) return
      if (!this.data.photoDragActive) {
        if (drag.ended || drag.scrolling || drag.key == null || !this.data.selectionMode
          || this.isPhotoSelectionBlocked()) return

        const distanceX = Math.abs(point.clientX - drag.point.clientX)
        const distanceY = Math.abs(point.clientY - drag.point.clientY)
        if (Math.max(distanceX, distanceY) < PHOTO_DRAG_THRESHOLD) return
        if (distanceY >= distanceX) {
          drag.scrolling = true
          return
        }
        this.ignoredPhotoTap = drag.key
        this.startPhotoDrag(drag)
      }
      this.trackPhotoDrag(drag, point)
      if (drag.tiles) this.updatePhotoAutoScroll(drag)
    },
    onPhotoTouchEnd (e) {
      const drag = this.photoTouch
      if (!drag) return
      const point = e.changedTouches.find(touch => touch.identifier === drag.point.identifier)
      if (!point) return
      if (!this.data.photoDragActive) {
        this.photoTouch = null
        return
      }
      this.trackPhotoDrag(drag, point)
      this.stopPhotoAutoScroll()
      drag.ended = true
      if (drag.tiles) this.photoTouch = null
      this.setData({ photoDragActive: false })
    },
    cancelPhotoDrag () {
      this.stopPhotoAutoScroll()
      this.photoTouch = null
      if (this.data.photoDragActive) this.setData({ photoDragActive: false })
    },
    trackPhotoDrag (drag, point) {
      drag.lastTouch = point
      if (drag.tiles) {
        this.selectPhotosOnPath(drag, this.getPhotoDragPoint(drag, point))
      } else {
        drag.pendingPoints.push(point)
      }
    },
    selectPhotosOnPath (drag, point) {
      const from = drag.point
      drag.point = point
      if (from.clientX === point.clientX && from.clientY === point.clientY) return
      const dx = point.clientX - from.clientX
      const dy = point.clientY - from.clientY
      const action = getVerticalDragAction(drag, dx, dy)
      const retracting = action === 'deselect'
      drag.retractDistance = retracting ? (drag.retractDistance || 0) + Math.abs(dy) : 0
      const previousTileKey = drag.currentTileKey
      const previousRow = drag.currentRow
      if (action && action !== drag.verticalAction) {
        drag.verticalAction = action
        drag.retractStartKey = retracting ? previousTileKey : null
      }
      drag.currentTileKey = null
      const hits = getRowSelectionHits(drag, from, point, action)
      const enteredRowWhileSelecting = action === 'select' && hits.length > 0
      let lastCrossing
      let currentTile
      let reversedTileKey
      for (const tile of drag.tiles) {
        const crossing = getTileCrossing(from, point, tile)
        if (!crossing) continue
        if (crossing.endsInside) {
          drag.currentTileKey = tile.key
          lastCrossing = crossing
          currentTile = tile
        }
        if (retracting) continue
        if (tile.key !== previousTileKey || crossing.entry > 0) {
          hits.push({ key: tile.key, entry: crossing.entry, action })
        } else if (drag.tileTravel && hasReversedOnTile(drag.tileTravel, point, crossing.endsInside)) {
          reversedTileKey = tile.key
          drag.tileTravel = null
          if (drag.horizontalTravel && drag.horizontalTravel.tile.key === tile.key) {
            drag.horizontalTravel = null
          }
        }
      }
      const horizontalReturnKey = getHorizontalReturnKey(drag, from, point, previousTileKey, currentTile, !action)
      if (horizontalReturnKey != null) {
        if (horizontalReturnKey === previousTileKey) drag.tileTravel = null
        hits.unshift({ key: horizontalReturnKey, entry: 0, action: 'reverse' })
      }
      if (reversedTileKey != null && reversedTileKey !== horizontalReturnKey) {
        hits.unshift({ key: reversedTileKey, entry: 0, action: 'reverse' })
      }
      if (retracting) {
        drag.tileTravel = null
        if (drag.retractStartKey != null
          && (drag.retractDistance >= PHOTO_DRAG_THRESHOLD || drag.currentTileKey !== drag.retractStartKey)) {
          hits.push({ key: drag.retractStartKey, entry: 0, action: 'deselect' })
          drag.retractStartKey = null
        }
      } else if (drag.currentTileKey !== previousTileKey) {
        drag.tileTravel = lastCrossing ? getTileTravel(from, point, lastCrossing.entry) : null
      }
      const turnTile = drag.turnTile
      if (action) {
        const rememberTurn = retracting
          ? drag.retractDistance >= PHOTO_DRAG_THRESHOLD || drag.currentRow !== previousRow || turnTile
          : enteredRowWhileSelecting || (turnTile && turnTile.action === action && turnTile.key === drag.currentTileKey)
        drag.turnTile = rememberTurn && drag.currentTileKey != null ? {
          key: drag.currentTileKey,
          x: point.clientX,
          action,
        } : null
      } else if (turnTile && turnTile.key === previousTileKey) {
        const turnDistance = point.clientX - turnTile.x
        if (drag.currentTileKey !== previousTileKey || Math.abs(turnDistance) >= PHOTO_DRAG_THRESHOLD) {
          if (turnDistance < 0) {
            hits.push({ key: previousTileKey, entry: 0, action: 'deselect' })
          }
          drag.turnTile = null
        }
      }
      if (!hits.length) return
      hits.sort((a, b) => a.entry - b.entry)
      const selectedKeys = new Set(this.data.selectedKeys)
      let changed = false
      for (const { key, action } of hits) {
        const wasSelected = selectedKeys.has(key)
        if (key === drag.longPressKey && wasSelected) continue
        if (action === 'deselect') {
          if (selectedKeys.delete(key)) {
            drag.removedKeys.add(key)
            changed = true
          }
          continue
        }
        if (action === 'select' && wasSelected) continue
        if (action === 'reverse' && !wasSelected && !drag.removedKeys.has(key)) continue
        if (toggleSelectedKey(selectedKeys, key)) {
          if (wasSelected) drag.removedKeys.add(key)
          else drag.removedKeys.delete(key)
          changed = true
        } else if (!drag.limitNotified) {
          this.$toast(`单次最多选择${MAX_BATCH_OPERATION_COUNT}个文件`)
          drag.limitNotified = true
        }
      }
      if (changed) this.updatePhotoSelection(selectedKeys, true)
    },
    shouldIgnorePhotoTap (key) {
      if (this.ignoredPhotoTap !== key) return false
      this.ignoredPhotoTap = null
      return true
    },
    toggleImageSelection (key) {
      const selectedKeys = new Set(this.data.selectedKeys)
      if (!toggleSelectedKey(selectedKeys, key)) {
        this.$toast(`单次最多选择${MAX_BATCH_OPERATION_COUNT}个文件`)
        return false
      }
      this.updatePhotoSelection(selectedKeys)
      return true
    },
    cancelSelection (event) {
      if (this.isPhotoSelectionBlocked()) return
      this.cancelPhotoDrag()
      if (event && event.type === 'cancel' && this.data.selectedKeys.length) {
        this.updatePhotoSelection(new Set())
      } else {
        this.setData({ selectionMode: false, selectedKeys: [] })
      }
    },
    updatePhotoSelection (selectedKeys, fromDrag = false) {
      this.setData({ selectionMode: selectedKeys.size > 0, selectedKeys: [...selectedKeys] })
      const now = Date.now()
      if (fromDrag && now - (this.lastPhotoVibration || 0) < PHOTO_DRAG_VIBRATION_INTERVAL) return
      this.lastPhotoVibration = now
      wx.vibrateShort({ type: 'light', fail () {} })
    },
  },
})
