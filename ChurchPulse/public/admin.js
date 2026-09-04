async function loadAnalytics() {
  try {
    const response = await fetch("/api/analytics/overview", {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      throw new Error("Could not load analytics");
    }

    const data = await response.json();

    document.getElementById("totalVisitors").textContent =
      data.visitors.total_visitors;

    document.getElementById("visitorsThisMonth").textContent =
      data.visitors.visitors_this_month;

    document.getElementById("visitorsLast7Days").textContent =
      data.visitors.visitors_last_7_days;

    document.getElementById("unassignedVisitors").textContent =
      data.visitors.unassigned_visitors;

    document.getElementById("completedTasks").textContent =
      data.tasks.completed_tasks;

    document.getElementById("overdueTasks").textContent =
      data.tasks.overdue_tasks;

    document.getElementById("sourceBreakdown").innerHTML =
      data.sources.length
        ? data.sources
            .map(
              item => `
                <div class="analytics-row">
                  <span>${formatSource(item.source)}</span>
                  <span class="analytics-value">${item.total}</span>
                </div>
              `
            )
            .join("")
        : `<p>No visitor data yet.</p>`;

    document.getElementById("shepherdPerformance").innerHTML =
      data.shepherds.length
        ? data.shepherds
            .map(
              shepherd => `
                <div class="analytics-row">
                  <div>
                    <strong>${escapeHtml(shepherd.name)}</strong>
                    <div class="muted">
                      ${shepherd.completed_tasks} completed
                      · ${shepherd.overdue_tasks} overdue
                    </div>
                  </div>

                  <span class="analytics-value">
                    ${shepherd.total_tasks}
                  </span>
                </div>
              `
            )
            .join("")
        : `<p>No shepherd data yet.</p>`;
  } catch (error) {
    console.error(error);
  }
function formatSource(source) {
  return String(source || "unknown")
    .replace(/_/g, " ")
    .replace(/\b\w/g, char => char.toUpperCase());
}

document
  .getElementById("refreshAnalytics")
  ?.addEventListener("click", loadAnalytics);

loadAnalytics();
}

function formatSource(source) {
  return String(source || "unknown")
    .replace(/_/g, " ")
    .replace(/\b\w/g, char => char.toUpperCase());
}
function formatSource(source) {
  return String(source || "unknown")
    .replace(/_/g, " ")
    .replace(/\b\w/g, char => char.toUpperCase());
}

