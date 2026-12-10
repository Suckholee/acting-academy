const benefits = [
  {
    title: '오디션 신청 내역',
    detail: '지원한 오디션과 접수 내역을 한곳에서 확인하세요.',
    icon: '<path d="M9 6H5v15h14V6h-4"/><rect x="9" y="3" width="6" height="6" rx="1"/><path d="m9 15 2 2 4-4"/>',
  },
  {
    title: '내 포트폴리오',
    detail: '프로필과 연기 영상을 모아 나만의 포트폴리오를 만드세요.',
    icon: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18m-11 0v2h4v-2"/>',
  },
  {
    title: '회원 문의',
    detail: '아카데미에 문의를 남기고 답변을 확인하세요.',
    icon: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.8-4A8.5 8.5 0 1 1 21 11.5Z"/><path d="M9 11.5h.01m3.49 0h.01m3.49 0h.01" stroke-width="2.5"/>',
  },
];

function signupBenefits() {
  const items = benefits.map(({ title, detail, icon }) => `
    <li><span class="signup-benefit-icon"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${icon}</svg></span>
    <div><strong>${title}</strong><p>${detail}</p></div></li>`).join('');
  return `<aside class="signup-benefits" aria-labelledby="signup-benefits-title">
    <div class="signup-benefits-content">
      <h2 id="signup-benefits-title">가입하면 이런 기능을<br class="signup-desktop-break"> 이용할 수 있어요</h2>
      <ul>${items}</ul>
    </div>
  </aside>`;
}

module.exports = { signupBenefits };
