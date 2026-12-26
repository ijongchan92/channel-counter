# 채널 카운터 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (Native).

**Goal:** 총 조회수·구독자·최근 영상 조회수를 보여주는 홈 화면 웹앱.
**Architecture:** `core.js`(순수 로직과 API 호출, fetch 주입) + `app.js`(화면, 타이머) + `sw.js`(앱 껍데기만 캐시).
**Tech Stack:** HTML/JS, node --test, Playwright.
**Spec:** docs/superpowers/specs/2026-12-26-channel-counter-design.md

## Global Constraints
- 60초 갱신, 키는 localStorage에만, 외부 의존성 없음, API 응답은 캐시하지 않음.

## Review Focus
1. 구독자 비공개 → "비공개" (Task 1)
2. 한글 핸들·인코딩된 주소 (Task 1)
3. 영상이 없는 채널 → 빈 목록, 수치는 정상 표시 (Task 1)
4. 오프라인/키 오류 → 마지막 숫자 유지 + 이유 (Task 1, 2)
5. 자정이 지나면 "오늘 +" 기준 초기화 (Task 1)

### Task 1: core.js / test/core.test.js
- [x] 실패하는 테스트 → 구현 → 통과 → 커밋
- Produces: `parseChannel(text)→{type,value}`, `findChannels(q,key,fetch)→[{id,title}]`,
  `loadStats(id,key,fetch)→{title,views,subs|null,videos}`, `nextBaseline(old,date,stats)`,
  `localDate(Date)`, `ApiError.message`(한국어)

### Task 2: index.html, app.js, sw.js, manifest, icons / test/e2e.js
- [x] 가짜 API로 브라우저 검증: 설정, 후보 선택, 표시, 갱신, 오프라인, 재실행, 화면 가림 → 커밋
