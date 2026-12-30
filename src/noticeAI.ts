// "AI로 본문 작성"이 실제 AI를 부를 자리. LLM 연결 방식과 API 키를 팀과 정한 뒤 채운다.
// 지금은 어떤 내용도 밖으로 보내지 않는다.
export type DraftRequest = { title: string; category: string; eventDay: string; eventTime: string }

// 연결되어 있으면 본문 초안을, 아직 연결 전이면 null을 돌려준다.
export async function draftNoticeBody(_request: DraftRequest): Promise<string | null> {
  await new Promise(resolve => setTimeout(resolve, 600)) // "생성 중" 화면이 보이도록 잠깐 기다린다.
  return null
}
