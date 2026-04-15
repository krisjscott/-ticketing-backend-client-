const tokenInput = document.getElementById("tokenInput");
const saveTokenButton = document.getElementById("saveTokenButton");
const tokenStatus = document.getElementById("tokenStatus");
const ticketForm = document.getElementById("ticketForm");
const emailInput = document.getElementById("emailInput");
const textInput = document.getElementById("textInput");
const createResult = document.getElementById("createResult");
const categoryFilter = document.getElementById("categoryFilter");
const statusFilter = document.getElementById("statusFilter");
const urgencyFilter = document.getElementById("urgencyFilter");
const sortFilter = document.getElementById("sortFilter");
const slaFilter = document.getElementById("slaFilter");
const searchInput = document.getElementById("searchInput");
const searchButton = document.getElementById("searchButton");
const reviewOnlyButton = document.getElementById("reviewOnlyButton");
const refreshButton = document.getElementById("refreshButton");
const listStatus = document.getElementById("listStatus");
const ticketList = document.getElementById("ticketList");
const statTotal = document.getElementById("statTotal");
const statPending = document.getElementById("statPending");
const statHigh = document.getElementById("statHigh");
const statEscalated = document.getElementById("statEscalated");
const statBreached = document.getElementById("statBreached");

const ticketCache = new Map();

function getToken() {
    return localStorage.getItem("ticketing_api_token") || "";
}

function setTokenStatus(message, isError = false) {
    tokenStatus.textContent = message;
    tokenStatus.style.color = isError ? "var(--error)" : "var(--muted)";
}

function setResult(content, isError = false) {
    createResult.classList.remove("hidden");
    createResult.classList.toggle("error", isError);
    if (typeof content === "string") {
        createResult.innerHTML = content;
    } else {
        // If content is an object, stringify it for display
        createResult.innerHTML = `<pre>${escapeHtml(JSON.stringify(content, null, 2))}</pre>`;
    }
}

function clearResult() {
    createResult.classList.add("hidden");
    createResult.classList.remove("error");
    createResult.innerHTML = "";
}

function getHeaders() {
    const token = getToken();
    if (!token) {
        throw new Error("Please save your bearer token first.");
    }
    return {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`,
    };
}

function escapeHtml(value) {
    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

function formatApiResponse(data) {
    if (Array.isArray(data)) {
        // For arrays, map each item to JSON and join with separators
        return data.map(item => `<pre>${escapeHtml(JSON.stringify(item, null, 2))}</pre>`).join("<hr>");
    } else if (typeof data === "object" && data !== null) {
        // For objects, stringify and wrap in pre
        return `<pre>${escapeHtml(JSON.stringify(data, null, 2))}</pre>`;
    } else if (typeof data === "string") {
        // For strings, just escape
        return `<p>${escapeHtml(data)}</p>`;
    }
    return `<p>${escapeHtml(String(data))}</p>`;
}

function formatResponseDisplay(title, data) {
    return `<h3>${escapeHtml(title)}</h3>${formatApiResponse(data)}`;
}

function buildTicketUrl() {
    const params = new URLSearchParams();
    if (categoryFilter.value) {
        params.set("category", categoryFilter.value);
    }
    if (statusFilter.value) {
        params.set("status", statusFilter.value);
    }
    if (urgencyFilter.value) {
        params.set("urgency", urgencyFilter.value);
    }
    if (slaFilter.value) {
        params.set("sla_breached", slaFilter.value);
    }
    params.set("sort_by", sortFilter.value || "newest");
    return `/tickets/?${params.toString()}`;
}

async function loadStats() {
    try {
        const headers = getHeaders();
        const response = await fetch("/tickets/stats", { headers });
        const data = await response.json();
        if (!response.ok) {
            const error = data.detail || JSON.stringify(data, null, 2);
            throw new Error(error);
        }
        statTotal.textContent = data.total;
        statPending.textContent = data.pending_review;
        statHigh.textContent = data.high_priority;
        statEscalated.textContent = data.escalated;
        statBreached.textContent = data.breached;
    } catch (error) {
        statTotal.textContent = "-";
        statPending.textContent = "-";
        statHigh.textContent = "-";
        statEscalated.textContent = "-";
        statBreached.textContent = "-";
    }
}

function renderTicket(ticket) {
    const ticketId = ticket.ticket_id || ticket.id;
    const urgencyClass = (ticket.urgency || "").toLowerCase();
    const email = ticket.email || "Unknown";
    const category = ticket.category || "Unknown";
    const urgency = ticket.urgency || "Unknown";
    const status = ticket.status || "Unknown";
    const nextAction = ticket.next_action || "none";
    const escalationHint = ticket.escalation_hint || false;
    const showReviewActions = status === "needs_review";
    const warningNote = escalationHint
        ? `<p class="warning-note">High priority ticket requires human attention.</p>`
        : "";
    const escalationMsg = escalationHint
        ? `<p class="escalation-note">Escalation alert: Immediate attention required.</p>`
        : "";
    const nextActionNote = nextAction !== "none"
        ? `<p class="note"><strong>Next Action:</strong> ${escapeHtml(nextAction)}</p>`
        : "";

    return `
        <article class="ticket-card">
            <div class="ticket-topline">
                <div>
                    <div class="ticket-email">ID: ${escapeHtml(ticketId)} | ${escapeHtml(email)}</div>
                    <div class="hint">Status: ${escapeHtml(status)}</div>
                </div>
                <div class="ticket-meta">
                    <span class="pill">${escapeHtml(category)}</span>
                    <span class="pill ${escapeHtml(urgencyClass)}">${escapeHtml(urgency)}</span>
                    <span class="pill">${escapeHtml(status)}</span>
                </div>
            </div>
            ${warningNote}
            ${escalationMsg}
            ${nextActionNote}
            ${showReviewActions ? `
                <div class="review-actions">
                    <button class="primary-button" type="button" onclick="approveTicket(${ticketId})">Approve</button>
                    <button class="secondary-button" type="button" onclick="editTicket(${ticketId})">Edit</button>
                    <button class="secondary-button" type="button" onclick="closeTicket(${ticketId})">Close</button>
                </div>
            ` : ""}
        </article>
    `;
}

function cacheTickets(tickets) {
    ticketCache.clear();
    tickets.forEach((ticket) => ticketCache.set(ticket.ticket_id || ticket.id, ticket));
}

async function loadTickets(mode = "list") {
    listStatus.style.color = "var(--muted)";
    ticketList.innerHTML = "";

    try {
        const headers = getHeaders();
        let url = buildTicketUrl();
        let loadingMessage = "Loading tickets...";

        if (mode === "review") {
            url = `/tickets/review${slaFilter.value ? `?sla_breached=${encodeURIComponent(slaFilter.value)}` : ""}`;
            loadingMessage = "Loading tickets that need review...";
        } else if (mode === "search") {
            const searchTerm = searchInput.value.trim();
            if (!searchTerm) {
                throw new Error("Enter a search term first.");
            }
            url = `/tickets/search?q=${encodeURIComponent(searchTerm)}${slaFilter.value ? `&sla_breached=${encodeURIComponent(slaFilter.value)}` : ""}`;
            loadingMessage = `Searching for "${searchTerm}"...`;
        }

        listStatus.textContent = loadingMessage;

        const response = await fetch(url, { headers });
        const data = await response.json();
        if (!response.ok) {
            const errorMsg = data.detail || JSON.stringify(data, null, 2);
            throw new Error(errorMsg);
        }

        cacheTickets(data);
        if (data.length === 0) {
            ticketList.innerHTML = `<div class="empty-state">No tickets found for the selected view.</div>`;
            listStatus.textContent = "No tickets to display.";
            await loadStats();
            return;
        }

        ticketList.innerHTML = data.map(renderTicket).join("");
        listStatus.textContent = `${data.length} ticket${data.length === 1 ? "" : "s"} loaded.`;
        await loadStats();
    } catch (error) {
        listStatus.textContent = error.message;
        listStatus.style.color = "var(--error)";
    }
}

async function patchReview(ticketId, payload) {
    const headers = getHeaders();
    const response = await fetch(`/tickets/${ticketId}/review`, {
        method: "PATCH",
        headers,
        body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) {
        const errorMsg = data.detail || JSON.stringify(data, null, 2);
        throw new Error(errorMsg);
    }
    return data;
}

function compactTicketResult(label, data) {
    return `
        <p class="result-title">${escapeHtml(label)} — ID #${escapeHtml(String(data.id))}</p>
        <div class="result-pills">
            <span class="pill">${escapeHtml(data.category)}</span>
            <span class="pill ${escapeHtml(data.urgency.toLowerCase())}">${escapeHtml(data.urgency)}</span>
            <span class="pill">${escapeHtml(data.status)}</span>
        </div>
        <p class="result-meta">${escapeHtml(data.email)}</p>
        <p class="result-draft"><strong>Draft reply:</strong> ${escapeHtml(data.draft_reply || "")}</p>
    `;
}

async function approveTicket(ticketId) {
    try {
        const data = await patchReview(ticketId, { status: "approved" });
        setResult(compactTicketResult("Ticket Approved", data));
        await loadTickets(statusFilter.value === "needs_review" ? "review" : "list");
    } catch (error) {
        setResult(`<p class="result-title" style="color:var(--error)">Review Failed</p><pre>${escapeHtml(error.message)}</pre>`, true);
    }
}

async function closeTicket(ticketId) {
    try {
        const data = await patchReview(ticketId, { status: "closed" });
        setResult(compactTicketResult("Ticket Closed", data));
        await loadTickets(statusFilter.value === "needs_review" ? "review" : "list");
    } catch (error) {
        setResult(`<p class="result-title" style="color:var(--error)">Close Failed</p><pre>${escapeHtml(error.message)}</pre>`, true);
    }
}

async function editTicket(ticketId) {
    const currentTicket = ticketCache.get(ticketId);
    if (!currentTicket) {
        setResult("<h3>Review Failed</h3><p>Ticket details were not found in the current view.</p>", true);
        return;
    }

    const category = window.prompt("Update category: Billing, Technical, or General", currentTicket.category || "General");
    if (category === null) {
        return;
    }

    const urgency = window.prompt("Update urgency: High, Medium, or Low", currentTicket.urgency || "Low");
    if (urgency === null) {
        return;
    }

    const draftReply = window.prompt("Edit the draft reply before approval", "");
    if (draftReply === null) {
        return;
    }

    try {
        const data = await patchReview(ticketId, {
            category: category.trim(),
            urgency: urgency.trim(),
            draft_reply: draftReply.trim(),
            status: "approved",
        });
        setResult(compactTicketResult("Ticket Reviewed", data));
        await loadTickets(statusFilter.value === "needs_review" ? "review" : "list");
    } catch (error) {
        setResult(`<h3>Review Failed</h3><pre>${escapeHtml(error.message)}</pre>`, true);
    }
}

window.approveTicket = approveTicket;
window.closeTicket = closeTicket;
window.editTicket = editTicket;

saveTokenButton.addEventListener("click", async () => {
    const token = tokenInput.value.trim();
    if (!token) {
        setTokenStatus("Enter a bearer token before saving.", true);
        return;
    }
    localStorage.setItem("ticketing_api_token", token);
    setTokenStatus("Token saved. You can now submit and review tickets.");
    await loadStats();
});

ticketForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearResult();

    try {
        const headers = getHeaders();
        const payload = {
            email: emailInput.value.trim(),
            text: textInput.value.trim(),
        };

        const response = await fetch("/tickets/", {
            method: "POST",
            headers,
            body: JSON.stringify(payload),
        });
        const data = await response.json();
        if (!response.ok) {
            const errorMsg = data.detail || JSON.stringify(data, null, 2);
            throw new Error(errorMsg);
        }

        const slaTime = new Date(data.sla_due_at).toLocaleString();
        setResult(`
            <p class="result-title">Ticket Created — ID #${escapeHtml(String(data.id))}</p>
            <div class="result-pills">
                <span class="pill">${escapeHtml(data.category)}</span>
                <span class="pill ${escapeHtml(data.urgency.toLowerCase())}">${escapeHtml(data.urgency)}</span>
                <span class="pill">${escapeHtml(data.status)}</span>
            </div>
            <p class="result-meta">${escapeHtml(data.email)}</p>
            <p class="result-meta">SLA due: ${escapeHtml(slaTime)}</p>
            <p class="result-draft"><strong>Draft reply:</strong> ${escapeHtml(data.draft_reply || "")}</p>
        `);

        ticketForm.reset();
        await loadTickets();
    } catch (error) {
        const errorDisplay = error instanceof Error ? error.message : JSON.stringify(error, null, 2);
        setResult(`<h3>Request Failed</h3><pre>${escapeHtml(errorDisplay)}</pre>`, true);
    }
});

refreshButton.addEventListener("click", async () => {
    await loadTickets();
});

reviewOnlyButton.addEventListener("click", async () => {
    statusFilter.value = "needs_review";
    sortFilter.value = "urgency";
    await loadTickets("review");
});

searchButton.addEventListener("click", async () => {
    await loadTickets("search");
});

categoryFilter.addEventListener("change", async () => {
    await loadTickets();
});

statusFilter.addEventListener("change", async () => {
    await loadTickets(statusFilter.value === "needs_review" ? "review" : "list");
});

urgencyFilter.addEventListener("change", async () => {
    await loadTickets();
});

slaFilter.addEventListener("change", async () => {
    await loadTickets(statusFilter.value === "needs_review" ? "review" : "list");
});

sortFilter.addEventListener("change", async () => {
    await loadTickets();
});

window.addEventListener("DOMContentLoaded", async () => {
    const savedToken = getToken();
    if (savedToken) {
        tokenInput.value = savedToken;
        setTokenStatus("Saved token detected.");
        await loadStats();
    }
});
