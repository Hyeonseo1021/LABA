/** 로그인한 계정이 대표자인 연구실을 추가한다. */
export function createLab(data, name, institution) {
  const user = data.accounts.find(a => a.id === data.session)
  const id = crypto.randomUUID()
  data.labs.push({ id, name, institution, members: [
    { userId: user.id, name: user.name, department: '', position: '', role: '대표자', needsProfile: false },
  ] })
  return id
}
