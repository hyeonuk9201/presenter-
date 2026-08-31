/**
 * index.test.js
 * Ownership: index.html의 embedded module script 중, DOM 없이도
 * 소스 레벨에서 회귀를 잡을 수 있는 특정 지점만 검증한다.
 *
 * index.html은 하나의 거대한 비-모듈 스크립트라 실제 클릭/렌더링을
 * 자동화하려면 jsdom + 전체 부트스트랩(Store/CommandBus/MediaStore 등)이
 * 필요하다 — D-028에서 이 계층은 자동화 대상에서 제외하고 수동 검증
 * (ManualTestChecklist.md)으로 남기기로 결정했다.
 *
 * 이 파일은 그 예외로, "고쳤던 버그가 소스에서 다시 사라지는지"만
 * 문자열 레벨로 감시하는 회귀 가드다 — 실제 DOM 동작을 검증하지
 * 않는다(그건 여전히 ManualTestChecklist.md의 몫).
 */
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const html = readFileSync(join(__dirname, 'index.html'), 'utf8')
const cueListSource = readFileSync(join(__dirname, 'ui', 'CueList.js'), 'utf8')
const previewPanelSource = readFileSync(join(__dirname, 'ui', 'PreviewPanel.js'), 'utf8')

function extractModuleScript(source) {
  const match = source.match(/<script type="module">([\s\S]*?)<\/script>/)
  if (!match) throw new Error('index.html에서 <script type="module"> 블록을 찾을 수 없음')
  return match[1]
}

// '<elementId>' 버튼의 addEventListener('click', () => { ... }) 또는
// addEventListener('click', async () => { ... }) 콜백 본문만 중괄호
// 짝을 맞춰 추출한다.
function extractClickHandlerBody(script, elementId) {
  const marker = new RegExp(
    `document\\.getElementById\\('${elementId}'\\)\\.addEventListener\\('click',\\s*(?:async\\s*)?\\(\\)\\s*=>\\s*\\{`,
  )
  const match = marker.exec(script)
  if (!match) throw new Error(`'${elementId}' 클릭 핸들러를 찾을 수 없음`)

  const bodyStart = match.index + match[0].length
  let depth = 1
  let i = bodyStart
  while (depth > 0 && i < script.length) {
    if (script[i] === '{') depth++
    else if (script[i] === '}') depth--
    i++
  }
  return script.slice(bodyStart, i - 1)
}

function extractFunctionBody(script, functionName) {
  const marker = new RegExp(`(?:async\\s+)?function\\s+${functionName}\\s*\\([^)]*\\)\\s*\\{`)
  const match = marker.exec(script)
  if (!match) throw new Error(`${functionName}()을 찾을 수 없음`)

  const bodyStart = match.index + match[0].length
  let depth = 1
  let i = bodyStart
  while (depth > 0 && i < script.length) {
    if (script[i] === '{') depth++
    else if (script[i] === '}') depth--
    i++
  }
  return script.slice(bodyStart, i - 1)
}

// 주석(// 한 줄, /* 여러 줄) 안의 문자열은 제외하고 실제 코드에서만
// 특정 패턴을 찾기 위한 헬퍼 — 이 프로젝트 다른 파일들의 주석이 설명
// 목적으로 "prompt()"라는 문자열 자체를 자주 언급하기 때문에, 순수
// 텍스트 검색만으로는 오탐이 난다.
function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
}

describe('Library 모달 — pendingDeleteSongId 초기화 회귀 가드', () => {
  const script = extractModuleScript(html)
  const handlerBody = extractClickHandlerBody(script, 'library-btn')

  test('library-btn 클릭 핸들러가 pendingDeleteSongId를 null로 리셋한다', () => {
    // 이 assert가 깨지면 "삭제 1단계 후 모달을 닫았다 열면 2단계 확인이
    // 무력화되는" 버그가 되돌아온 것이다.
    assert.match(handlerBody, /pendingDeleteSongId\s*=\s*null/)
  })

  test('리셋이 모달을 화면에 띄우기 전에 실행된다', () => {
    const resetIndex = handlerBody.search(/pendingDeleteSongId\s*=\s*null/)
    const showIndex = handlerBody.indexOf("libraryModal.style.display = 'flex'")
    assert.notEqual(resetIndex, -1)
    assert.notEqual(showIndex, -1)
    assert.ok(resetIndex < showIndex, '리셋은 모달을 보여주기 전에 실행돼야 한다')
  })
})

describe('prompt() 취약점 근본 해결 회귀 가드 (2026-07-11)', () => {
  const script = extractModuleScript(html)
  const codeOnly = stripComments(script)

  test('실제 코드에는 prompt() 호출이 더 이상 없다', () => {
    // 이 assert가 깨지면 Section 추가나 스타일 프리셋 저장이 다시
    // 브라우저 네이티브 prompt()로 되돌아간 것이다 — 반복 호출 차단
    // 체크박스에 걸리면 버튼이 안 먹는 것처럼 보이는 그 버그.
    assert.doesNotMatch(codeOnly, /\bprompt\s*\(/)
  })

  test('showTextPrompt() 헬퍼가 정의돼 있다', () => {
    assert.match(codeOnly, /function showTextPrompt\(/)
  })

  test('add-section-btn 핸들러가 showTextPrompt()를 사용한다', () => {
    const body = extractClickHandlerBody(script, 'add-section-btn')
    assert.match(body, /await showTextPrompt\(/)
  })

  test('preset-save-btn 핸들러가 showTextPrompt()를 사용한다', () => {
    // presetSaveBtn은 getElementById가 아니라 변수로 참조되므로, 이
    // 핸들러가 프리셋 이름을 받을 때 showTextPrompt를 거치는지는
    // 전체 스크립트 안에서 "프리셋 이름" 호출 지점 근처를 직접 확인한다.
    const idx = codeOnly.indexOf("title: '프리셋 이름'")
    assert.notEqual(idx, -1, "'프리셋 이름' 호출부를 찾을 수 없음")
    assert.match(codeOnly.slice(Math.max(0, idx - 80), idx), /showTextPrompt/)
  })
})

describe('confirm() 잔존 제거 회귀 가드 (2026-07-11)', () => {
  // 9-32는 prompt()만 고쳤고, CueList Page 삭제/"초기화" 버튼의 confirm()
  // 두 곳은 같은 위험군(반복 대화상자 차단 시 버튼이 안 먹는 것처럼 보임)
  // 인데도 남아있었다 — 이번에 함께 제거했다. 전역 grep으로 이 두 곳이
  // 유일한 실사용처였음을 확인한 뒤 진행함(주석/문자열 언급은 이 테스트
  // 대상이 아니다, stripComments로 걸러낸다).
  const script = extractModuleScript(html)
  const codeOnly = stripComments(script)
  const cueListCodeOnly = stripComments(cueListSource)

  test('index.html 코드에는 confirm() 호출이 더 이상 없다', () => {
    assert.doesNotMatch(codeOnly, /\bconfirm\s*\(/)
  })

  test('ui/CueList.js 코드에는 confirm() 호출이 더 이상 없다', () => {
    assert.doesNotMatch(cueListCodeOnly, /\bconfirm\s*\(/)
  })

  test('"초기화" 버튼이 2단계 확인 패턴(clearBtnPending)을 쓴다', () => {
    assert.match(codeOnly, /clearBtnPending/)
  })

  test('CueList 삭제 버튼이 2단계 확인 패턴(pendingDeletePageId)을 쓴다', () => {
    assert.match(cueListCodeOnly, /pendingDeletePageId/)
  })
})

describe('EditDraft slice 2 연결 회귀 가드', () => {
  const script = extractModuleScript(html)
  const saveDraftBody = extractFunctionBody(script, 'saveDraft')

  test('CueList 위임 callback과 PreviewPanel Draft getter가 initUI에 연결된다', () => {
    assert.match(script, /onActivatePage:\s*page\s*=>\s*draftNavigationCoordinator\.request/)
    assert.match(script, /onRequestDeletePage:\s*page\s*=>\s*draftNavigationCoordinator\.request/)
    assert.match(script, /onRequestMutation:\s*intent\s*=>\s*draftNavigationCoordinator\.request\(intent\)/)
    assert.match(cueListSource, /typeof options\.onRequestMutation === 'function'[\s\S]*:\s*intent\s*=>\s*intent\(\)/)
    assert.match(script, /getDraftPage:\s*\(\)\s*=>\s*editDraftController\?\.getPage\(\)/)
    assert.match(previewPanelSource, /peekMediaCache\(page\.mediaId\)/)
  })

  test('saveDraft는 3-way merge 후 UPDATE_PAGE를 한 번만 await하고 그 뒤 clean 처리한다', () => {
    assert.match(saveDraftBody, /controller\.assessRebase\(latestPage\)/)
    assert.match(
      saveDraftBody,
      /mergeDraftPage\(latestPage, controller\.getPage\(\), controller\.getBase\(\)\)/,
    )
    assert.equal((saveDraftBody.match(/type:\s*'UPDATE_PAGE'/g) ?? []).length, 1)

    const executeIndex = saveDraftBody.indexOf("await execute({ type: 'UPDATE_PAGE'")
    const commitIndex = saveDraftBody.indexOf('controller.commit(committedPage)')
    assert.notEqual(executeIndex, -1)
    assert.notEqual(commitIndex, -1)
    assert.ok(executeIndex < commitIndex, 'Draft clean 처리는 execute Promise 완료 뒤여야 한다')
  })

  test('저장 및 coordinator mutation 경합은 공통 busy 잠금과 선두 guard로 차단한다', () => {
    const patchBody = extractFunctionBody(script, 'patchEditDraft')
    const updateBody = extractFunctionBody(script, 'updateDraftUI')
    const coordinatorBody = extractFunctionBody(script, 'createDraftNavigationCoordinator')
    assert.match(saveDraftBody.trimStart(), /^if \(draftSaveInFlight \|\| isDraftMutationInFlight\(\)\) return false/)
    assert.match(patchBody.trimStart(), /^if \(draftSaveInFlight \|\| isDraftMutationInFlight\(\)\) return false/)
    assert.match(updateBody, /const isBusy = draftSaveInFlight \|\| isMutationBusy/)
    assert.match(updateBody, /setDraftBusyUI\(isBusy\)/)
    assert.match(coordinatorBody, /createDraftMutationLock\(\{[\s\S]*getController:\s*\(\)\s*=>\s*editDraftController/)
    assert.match(coordinatorBody, /await mutationLock\.run\(intent\)/)
    assert.match(script, /if \(pendingIntent \|\| isResolving \|\| draftSaveInFlight \|\| mutationLock\.isInFlight\(\)\) return false/)
    assert.match(saveDraftBody, /controller\.lock\(\)[\s\S]*await execute[\s\S]*controller\.unlock\(\)/)
    assert.match(script, /draftBusyControls\s*=\s*\[[\s\S]*lyricsInput[\s\S]*presetApplyBtn[\s\S]*saveBtn/)
    assert.match(script, /draftBusyContainers\s*=\s*\[[\s\S]*cue-list-el[\s\S]*libraryModal[\s\S]*sectionListModal/)
  })

  test('성공한 rebase는 caret 보존 loadFormValues로 폼과 working을 동기화한다', () => {
    const loadBody = extractFunctionBody(script, 'loadEditorForm')
    const formBody = extractFunctionBody(script, 'loadFormValues')
    assert.match(loadBody, /loadFormValues\(result\.page\)/)
    assert.match(formBody, /setSelectionRange\(/)
  })

  test('Page 생명주기 위험 경로는 dirty Draft coordinator를 통과한다', () => {
    assert.match(script, /runDraftProtected\(async \(\) => \{\s*try \{\s*await execute\(\{ type: 'IMPORT_SONG_AS_SECTION'/)
    assert.match(script, /runDraftProtected\(async \(\) => \{\s*try \{\s*await execute\(\{ type: 'REIMPORT_SONG_SECTION'/)
    assert.match(script, /runDraftProtected\(async \(\) => \{\s*resetImportConfirm\(\)\s*try \{\s*applyImportToStorage\(data\)/)
    assert.match(script, /add-media-btn'\)\.addEventListener\('click',[\s\S]*runDraftProtected/)
    assert.match(cueListSource, /onRequestMutation\(\(\)\s*=>\s*execute\(\{[\s\S]*type:\s*'MOVE_PAGE_TO_SECTION'/)
    assert.match(cueListSource, /onRequestMutation\(\(\)\s*=>\s*execute\(\{ type:\s*'MOVE_PAGE'/)
    assert.match(script, /runDraftProtected\(async \(\) => \{[\s\S]*type: 'MOVE_SECTION_GROUP'/)
    assert.match(script, /runDraftProtected\(async \(\) => \{[\s\S]*type: 'MOVE_PAGE_TO_SECTION'/)
    assert.match(script, /runDraftProtected\(async \(\) => \{[\s\S]*type: 'REMOVE_SECTION'/)
  })

  test('Library 미디어 저장/삭제 side effect도 coordinator 뒤에서 실행한다', () => {
    const wireBody = extractFunctionBody(script, 'wireMediaAddButton')
    assert.match(wireBody, /await runDraftProtected\(async \(\) => \{[\s\S]*await putMedia\(/)
    assert.match(script, /await runDraftProtected\(async \(\) => \{[\s\S]*await removeMedia\(/)
  })

  test('dirty navigation choice와 beforeunload 보호가 존재한다', () => {
    assert.match(script, /draft-save-continue-btn/)
    assert.match(script, /draft-discard-continue-btn/)
    assert.match(script, /draft-cancel-btn/)
    assert.match(script, /window\.addEventListener\('beforeunload'/)
    assert.match(script, /editDraftController\?\.isDirty\(\)/)
  })

  test('편집 가능한 입력의 Ctrl\/Cmd+Z는 앱 History 분기 전에 빠져나간다', () => {
    const editableGuardIndex = script.indexOf('if ((isUndoCombo || isRedoCombo) && isEditableTarget) return')
    const preventDefaultIndex = script.indexOf('e.preventDefault()', editableGuardIndex)
    assert.notEqual(editableGuardIndex, -1)
    assert.notEqual(preventDefaultIndex, -1)
    assert.ok(editableGuardIndex < preventDefaultIndex)
  })

  test('D-020 initUI 호출은 beforeunload 등록 뒤 module script 마지막에 있다', () => {
    const beforeUnloadIndex = script.indexOf("window.addEventListener('beforeunload'")
    const initCallIndex = script.lastIndexOf('initUI()')
    assert.ok(beforeUnloadIndex < initCallIndex)
    assert.match(script.slice(initCallIndex), /^initUI\(\)\s*$/)
  })
})
