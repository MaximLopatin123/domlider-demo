const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// Content is visible without JS; animate only the first actual entry into view.
if (!reduced.matches && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      if (reduced.matches || entry.target.contains(document.activeElement)) continue;
      entry.target.animate(
        [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 460, easing: 'cubic-bezier(.22,1,.36,1)' }
      );
    }
  }, { threshold: .12 });
  document.querySelectorAll('.section-head, .home-section-head, .house-card, .home-object, .service-row, .reading-card').forEach(el => {
    if (el.getBoundingClientRect().top > innerHeight) observer.observe(el);
  });
}
