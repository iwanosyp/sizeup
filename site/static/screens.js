// The app's screens on the front page: Back and Next beside swiping. Never moves by itself.
{
  const row = document.querySelector('.shots'), turn = document.querySelector('.turn'), [back, next] = turn.children;
  const step = () => row.children[1].offsetLeft - row.children[0].offsetLeft;
  const show = () => {
    const room = row.scrollWidth - row.clientWidth;
    turn.hidden = room < 2;
    back.disabled = row.scrollLeft < 2;
    next.disabled = row.scrollLeft > room - 2;
  };
  turn.addEventListener('click', (e) => { const by = e.target.dataset.by; if (by) row.scrollBy({ left: by * step() }); });
  row.addEventListener('scroll', show, { passive: true });
  addEventListener('resize', show);
  show();
}
