/**
 * EditDraft.js
 * 편집 중인 Page의 대상 필드만 임시 보관하는 순수 UI 모델.
 * Store/Command/History/Persistence와 연결하지 않는다.
 */

const FLAT_DRAFT_FIELDS = Object.freeze([
  'text',
  'label',
  'fontSize',
  'horizontalAlign',
  'verticalAlign',
  'color',
  'lineHeight',
  'fontWeight',
  'textStroke',
  'textShadow',
])

export const EDIT_DRAFT_FIELDS = Object.freeze([
  'text',
  'label',
  'transition.type',
  'fontSize',
  'horizontalAlign',
  'verticalAlign',
  'color',
  'lineHeight',
  'fontWeight',
  'textStroke',
  'textShadow',
])

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key)
}

function cloneValue(value) {
  if (Array.isArray(value)) return value.map(cloneValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cloneValue(item)]))
  }
  return value
}

function freezeValue(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.values(value).forEach(freezeValue)
  return Object.freeze(value)
}

function snapshot(page) {
  return freezeValue(cloneValue(page))
}

function assertPage(page, name) {
  if (!page || typeof page !== 'object') {
    throw new TypeError(`[EditDraft] ${name}는 Page 객체여야 한다`)
  }
}

function isSameValue(left, right) {
  if (Object.is(left, right)) return true
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false

  const leftKeys = Object.keys(left)
  const rightKeys = Object.keys(right)
  if (leftKeys.length !== rightKeys.length) return false
  return leftKeys.every(key => hasOwn(right, key) && isSameValue(left[key], right[key]))
}

/** Draft가 소유하는 필드만 뽑는다. */
export function projectDraftPage(page) {
  assertPage(page, 'page')
  const projection = {}
  for (const field of FLAT_DRAFT_FIELDS) projection[field] = page[field]
  projection.transition = { type: page.transition?.type }
  return projection
}

function projectionValue(projection, field) {
  return field === 'transition.type' ? projection.transition.type : projection[field]
}

function setDraftField(page, field, value) {
  if (field === 'transition.type') {
    return { ...page, transition: { ...(page.transition ?? {}), type: value } }
  }
  return { ...page, [field]: value }
}

function sameDraftFields(leftPage, rightPage) {
  const left = projectDraftPage(leftPage)
  const right = projectDraftPage(rightPage)
  return EDIT_DRAFT_FIELDS.every(field => Object.is(
    projectionValue(left, field),
    projectionValue(right, field),
  ))
}

/**
 * 최신 committed Page의 비-Draft 필드를 보존하면서 Draft 대상 필드를 합성한다.
 * basePage가 있으면 base 대비 실제로 바뀐 필드만 적용하는 3-way merge이고,
 * 없으면 Preview용으로 Draft 대상 필드를 모두 적용한다.
 */
export function mergeDraftPage(latestCommittedPage, draftPage, basePage = null) {
  assertPage(latestCommittedPage, 'latestCommittedPage')
  assertPage(draftPage, 'draftPage')
  if (basePage) assertPage(basePage, 'basePage')
  if (latestCommittedPage.id !== draftPage.id || (basePage && basePage.id !== draftPage.id)) {
    throw new Error('[EditDraft] 서로 다른 Page는 merge할 수 없다')
  }

  let merged = cloneValue(latestCommittedPage)
  const projection = projectDraftPage(draftPage)
  const baseProjection = basePage ? projectDraftPage(basePage) : null
  for (const field of EDIT_DRAFT_FIELDS) {
    const workingValue = projectionValue(projection, field)
    if (!baseProjection || !Object.is(workingValue, projectionValue(baseProjection, field))) {
      merged = setDraftField(merged, field, workingValue)
    }
  }
  return merged
}

/**
 * 3-way rebase 가능 여부를 판정한다. 같은 필드를 양쪽이 서로 다르게
 * 변경한 경우만 conflict이며, 삭제되었거나 id가 달라지면 missing이다.
 */
export function assessDraftRebase(basePage, workingPage, latestCommittedPage) {
  assertPage(basePage, 'basePage')
  assertPage(workingPage, 'workingPage')
  if (!latestCommittedPage || latestCommittedPage.id !== basePage.id) {
    return { status: 'missing', conflicts: [] }
  }

  const base = projectDraftPage(basePage)
  const working = projectDraftPage(workingPage)
  const latest = projectDraftPage(latestCommittedPage)
  const conflicts = EDIT_DRAFT_FIELDS.filter(field => {
    const baseValue = projectionValue(base, field)
    const workingValue = projectionValue(working, field)
    const latestValue = projectionValue(latest, field)
    return !Object.is(workingValue, baseValue) &&
      !Object.is(latestValue, baseValue) &&
      !Object.is(workingValue, latestValue)
  })

  return { status: conflicts.length > 0 ? 'conflict' : 'ready', conflicts }
}

/**
 * coordinator가 비동기 Page mutation을 실행하는 동안 현재 Draft를 잠근다.
 * busy 해제와 unlock은 intent 성공/실패와 무관하게 반드시 함께 끝난다.
 */
export function createDraftMutationLock({ getController, onBusyChange = () => {} } = {}) {
  const readController = typeof getController === 'function' ? getController : () => null
  let inFlight = false

  async function run(intent) {
    if (inFlight || typeof intent !== 'function') return false

    const controller = readController()
    inFlight = true
    try {
      controller?.lock()
      onBusyChange(true)
      await intent()
      return true
    } finally {
      try {
        controller?.unlock()
      } finally {
        inFlight = false
        onBusyChange(false)
      }
    }
  }

  return Object.freeze({
    run,
    isInFlight: () => inFlight,
  })
}

export function createEditDraft(page) {
  assertPage(page, 'page')

  let basePage = snapshot(page)
  let workingPage = snapshot(page)
  let revision = 0
  let locked = false

  function getPage() {
    return cloneValue(workingPage)
  }

  function getBase() {
    return cloneValue(basePage)
  }

  function patch(changes = {}) {
    if (locked) return getPage()
    if (!changes || typeof changes !== 'object') return getPage()

    let next = workingPage
    for (const field of FLAT_DRAFT_FIELDS) {
      if (hasOwn(changes, field) && !Object.is(next[field], changes[field])) {
        next = setDraftField(next, field, changes[field])
      }
    }

    let transitionType
    let hasTransitionType = false
    if (changes.transition && typeof changes.transition === 'object' && hasOwn(changes.transition, 'type')) {
      transitionType = changes.transition.type
      hasTransitionType = true
    }
    if (hasOwn(changes, 'transition.type')) {
      transitionType = changes['transition.type']
      hasTransitionType = true
    }
    if (hasTransitionType && !Object.is(next.transition?.type, transitionType)) {
      next = setDraftField(next, 'transition.type', transitionType)
    }

    if (!isSameValue(next, workingPage)) {
      workingPage = snapshot(next)
      revision += 1
    }
    return getPage()
  }

  function isDirty() {
    return !sameDraftFields(basePage, workingPage)
  }

  function discard() {
    if (!isSameValue(workingPage, basePage)) {
      workingPage = snapshot(basePage)
      revision += 1
    }
    return getPage()
  }

  function commit(latestCommittedPage = basePage) {
    const committed = mergeDraftPage(latestCommittedPage, workingPage, basePage)
    if (!isSameValue(committed, workingPage)) revision += 1
    basePage = snapshot(committed)
    workingPage = snapshot(committed)
    return getPage()
  }

  function assessRebase(latestCommittedPage) {
    return assessDraftRebase(basePage, workingPage, latestCommittedPage)
  }

  function rebase(latestCommittedPage) {
    const assessment = assessRebase(latestCommittedPage)
    if (assessment.status !== 'ready') return assessment

    const baseProjection = projectDraftPage(basePage)
    const workingProjection = projectDraftPage(workingPage)
    let rebased = cloneValue(latestCommittedPage)
    for (const field of EDIT_DRAFT_FIELDS) {
      const baseValue = projectionValue(baseProjection, field)
      const workingValue = projectionValue(workingProjection, field)
      if (!Object.is(workingValue, baseValue)) {
        rebased = setDraftField(rebased, field, workingValue)
      }
    }

    if (!isSameValue(rebased, workingPage)) revision += 1
    basePage = snapshot(latestCommittedPage)
    workingPage = snapshot(rebased)
    return { status: 'rebased', conflicts: [], page: getPage() }
  }

  function lock() {
    locked = true
  }

  function unlock() {
    locked = false
  }

  return Object.freeze({
    get id() { return basePage.id },
    get revision() { return revision },
    getRevision: () => revision,
    getPage,
    getBase,
    lock,
    unlock,
    patch,
    isDirty,
    commit,
    discard,
    assessRebase,
    rebase,
  })
}

export const beginEditDraft = createEditDraft
