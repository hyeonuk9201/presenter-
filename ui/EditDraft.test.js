import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  EDIT_DRAFT_FIELDS,
  assessDraftRebase,
  createDraftMutationLock,
  createEditDraft,
  mergeDraftPage,
  projectDraftPage,
} from './EditDraft.js'

function makePage(overrides = {}) {
  return {
    id: 'page-1',
    type: 'text',
    text: '원본',
    label: '라벨',
    mediaId: 'media-1',
    backgroundMediaId: 'background-1',
    backgroundMediaType: 'image',
    sectionId: 'section-1',
    transition: { type: 'none', duration: 450 },
    fontSize: 72,
    horizontalAlign: 'center',
    verticalAlign: 'bottom',
    color: '#ffffff',
    lineHeight: 1.3,
    fontWeight: 'normal',
    textStroke: 0,
    textShadow: false,
    ...overrides,
  }
}

describe('EditDraft projection과 불변성', () => {
  test('projection은 계약된 대상 필드만 포함하고 원본/getter 변경이 내부로 새지 않는다', () => {
    const original = makePage()
    const draft = createEditDraft(original)

    draft.patch({ text: '수정', mediaId: '무시', sectionId: '무시' })
    const exposed = draft.getPage()
    exposed.text = '외부 변경'
    exposed.transition.duration = 999

    assert.equal(original.text, '원본')
    assert.equal(original.mediaId, 'media-1')
    assert.equal(draft.getPage().text, '수정')
    assert.equal(draft.getPage().transition.duration, 450)
    assert.deepEqual(Object.keys(projectDraftPage(original)), [
      'text', 'label', 'fontSize', 'horizontalAlign', 'verticalAlign', 'color',
      'lineHeight', 'fontWeight', 'textStroke', 'textShadow', 'transition',
    ])
    assert.deepEqual(EDIT_DRAFT_FIELDS, [
      'text', 'label', 'transition.type', 'fontSize', 'horizontalAlign',
      'verticalAlign', 'color', 'lineHeight', 'fontWeight', 'textStroke', 'textShadow',
    ])
  })
})

describe('EditDraft patch와 revision', () => {
  test('실제 대상 필드 변경 때만 revision을 한 번 올리고 revert하면 dirty가 풀린다', () => {
    const draft = createEditDraft(makePage())

    draft.patch({ mediaId: 'ignored' })
    draft.patch({ text: '원본' })
    assert.equal(draft.revision, 0)
    assert.equal(draft.isDirty(), false)

    draft.patch({ text: '수정', color: '#00ff00' })
    assert.equal(draft.getRevision(), 1)
    assert.equal(draft.isDirty(), true)

    draft.patch({ text: '수정', color: '#00ff00' })
    assert.equal(draft.revision, 1)

    draft.patch({ text: '원본', color: '#ffffff' })
    assert.equal(draft.revision, 2)
    assert.equal(draft.isDirty(), false)
  })

  test('transition.type만 nested merge하고 duration은 보존한다', () => {
    const draft = createEditDraft(makePage())
    draft.patch({ transition: { type: 'fade', duration: 999 } })

    assert.deepEqual(draft.getPage().transition, { type: 'fade', duration: 450 })
    assert.equal(draft.revision, 1)
  })

  test('저장 lock 중 들어온 patch는 working/revision을 바꾸지 않는다', () => {
    const draft = createEditDraft(makePage())
    draft.patch({ text: '저장할 값' })
    const revisionAtSave = draft.revision

    draft.lock()
    draft.patch({ text: 'await 중 뒤늦은 입력', color: '#00ff00' })

    assert.equal(draft.getPage().text, '저장할 값')
    assert.equal(draft.getPage().color, '#ffffff')
    assert.equal(draft.revision, revisionAtSave)

    draft.unlock()
    draft.patch({ text: '저장 후 입력' })
    assert.equal(draft.getPage().text, '저장 후 입력')
    assert.equal(draft.revision, revisionAtSave + 1)
  })

  test('비동기 mutation lock은 경합 입력/저장을 막고 실패해도 finally에서 해제한다', async () => {
    const draft = createEditDraft(makePage())
    draft.patch({ text: '저장할 Draft' })
    let releaseMutation
    const mutationBarrier = new Promise(resolve => { releaseMutation = resolve })
    const busyStates = []
    const mutationLock = createDraftMutationLock({
      getController: () => draft,
      onBusyChange: value => busyStates.push(value),
    })

    const mutation = mutationLock.run(async () => {
      await mutationBarrier
    })

    assert.equal(mutationLock.isInFlight(), true)
    draft.patch({ text: '경합 입력' })
    const saveAttempt = mutationLock.isInFlight() ? false : true
    assert.equal(saveAttempt, false)
    assert.equal(draft.getPage().text, '저장할 Draft')

    releaseMutation()
    assert.equal(await mutation, true)
    assert.deepEqual(busyStates, [true, false])
    assert.equal(mutationLock.isInFlight(), false)

    await assert.rejects(
      mutationLock.run(async () => { throw new Error('mutation 실패') }),
      /mutation 실패/,
    )
    assert.equal(mutationLock.isInFlight(), false)
    draft.patch({ text: '실패 후 입력' })
    assert.equal(draft.getPage().text, '실패 후 입력')
  })
})

describe('EditDraft commit/discard/merge', () => {
  test('discard는 base로 복귀하고 commit은 현재 결과를 새 base로 확정한다', () => {
    const draft = createEditDraft(makePage())
    draft.patch({ text: '버릴 값' })
    assert.equal(draft.discard().text, '원본')
    assert.equal(draft.isDirty(), false)

    draft.patch({ text: '확정 값' })
    const committed = draft.commit()
    assert.equal(committed.text, '확정 값')
    assert.equal(draft.getBase().text, '확정 값')
    assert.equal(draft.isDirty(), false)
  })

  test('merge는 Draft 대상 필드만 옮기고 최신 Page의 나머지 필드를 보존한다', () => {
    const latest = makePage({
      id: 'page-1',
      mediaId: 'media-latest',
      backgroundMediaId: 'background-latest',
      sectionId: 'section-latest',
      transition: { type: 'cut', duration: 900 },
    })
    const draftPage = makePage({
      text: 'draft text',
      label: 'draft label',
      transition: { type: 'fade', duration: 100 },
      mediaId: 'media-old',
      backgroundMediaId: 'background-old',
      sectionId: 'section-old',
    })

    const merged = mergeDraftPage(latest, draftPage)
    assert.equal(merged.id, 'page-1')
    assert.equal(merged.mediaId, 'media-latest')
    assert.equal(merged.backgroundMediaId, 'background-latest')
    assert.equal(merged.sectionId, 'section-latest')
    assert.deepEqual(merged.transition, { type: 'fade', duration: 900 })
    assert.equal(merged.text, 'draft text')
    assert.equal(merged.label, 'draft label')
  })

  test('3-way merge는 base 대비 바뀐 Draft 필드만 적용하고 최신 외부 변경을 보존한다', () => {
    const base = makePage()
    const working = makePage({
      text: '로컬 text',
      transition: { type: 'fade', duration: 100 },
    })
    const latest = makePage({
      color: '#ff0000',
      mediaId: 'media-latest',
      backgroundMediaId: 'background-latest',
      backgroundMediaType: 'video',
      sectionId: 'section-latest',
      transition: { type: 'none', duration: 900 },
    })

    const merged = mergeDraftPage(latest, working, base)

    assert.equal(merged.id, 'page-1')
    assert.equal(merged.text, '로컬 text')
    assert.equal(merged.color, '#ff0000')
    assert.equal(merged.mediaId, 'media-latest')
    assert.equal(merged.backgroundMediaId, 'background-latest')
    assert.equal(merged.backgroundMediaType, 'video')
    assert.equal(merged.sectionId, 'section-latest')
    assert.deepEqual(merged.transition, { type: 'fade', duration: 900 })
  })

  test('commit도 3-way merge 결과를 base/working으로 확정한다', () => {
    const draft = createEditDraft(makePage())
    draft.patch({ text: '로컬 text' })

    const committed = draft.commit(makePage({
      color: '#ff0000',
      mediaId: 'media-latest',
      transition: { type: 'none', duration: 900 },
    }))

    assert.equal(committed.text, '로컬 text')
    assert.equal(committed.color, '#ff0000')
    assert.equal(committed.mediaId, 'media-latest')
    assert.equal(committed.transition.duration, 900)
    assert.equal(draft.isDirty(), false)
  })
})

describe('EditDraft rebase 판정', () => {
  test('삭제되었거나 다른 id이면 missing으로 판정한다', () => {
    const base = makePage()
    const working = { ...base, text: '수정' }

    assert.equal(assessDraftRebase(base, working, null).status, 'missing')
    assert.equal(assessDraftRebase(base, working, makePage({ id: 'page-2' })).status, 'missing')
  })

  test('같은 Draft 필드를 서로 다르게 바꾸면 conflict이며 상태를 변경하지 않는다', () => {
    const draft = createEditDraft(makePage())
    draft.patch({ text: '로컬 수정' })
    const before = draft.getPage()
    const result = draft.rebase(makePage({ text: '외부 수정' }))

    assert.deepEqual(result, { status: 'conflict', conflicts: ['text'] })
    assert.deepEqual(draft.getPage(), before)
  })

  test('충돌 없는 rebase는 로컬 변경과 최신 committed 비-Draft 필드를 함께 보존한다', () => {
    const draft = createEditDraft(makePage())
    draft.patch({ text: '로컬 수정' })
    const result = draft.rebase(makePage({
      color: '#ff0000',
      mediaId: 'media-latest',
      sectionId: 'section-latest',
    }))

    assert.equal(result.status, 'rebased')
    assert.equal(result.page.text, '로컬 수정')
    assert.equal(result.page.color, '#ff0000')
    assert.equal(result.page.mediaId, 'media-latest')
    assert.equal(result.page.sectionId, 'section-latest')
    assert.equal(draft.isDirty(), true)
  })
})
