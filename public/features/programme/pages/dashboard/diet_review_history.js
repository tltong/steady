export function dietReviewHistory(container, { currentWeek, listReviews, renderReviews }) {
  let displayedWeek;
  let revision = 0;

  async function load(week) {
    displayedWeek = week;
    const requested = ++revision;
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    status.textContent = "Loading past calorie reviews…";
    container.replaceChildren(status);
    try {
      const reviews = await listReviews();
      if (requested !== revision) return;
      container.replaceChildren(renderReviews(reviews.filter(review => review?.week && review.week < week)));
    } catch {
      if (requested !== revision) return;
      status.textContent = "Couldn’t load past calorie reviews.";
      const retry = document.createElement("button");
      retry.className = "account-button";
      retry.type = "button";
      retry.textContent = "Try again";
      retry.addEventListener("click", () => { void load(currentWeek()); }, { once: true });
      container.append(retry);
    }
  }

  return {
    show(visible) {
      container.hidden = !visible;
      if (!visible) return;
      const week = currentWeek();
      if (week !== displayedWeek) void load(week);
    },
  };
}
