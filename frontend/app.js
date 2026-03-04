(() => {
    const tg = window.Telegram?.WebApp;
    if (tg) {
        tg.expand();
    }

    const PAGES = {
        MAIN: "main",
        PRICES: "prices",
        RECORD: "record",
        PORTFOLIO: "portfolio",
        ME: "me",
    };

    const SLOT_DEFS = [
        { label: "11:00-12:00", start: "11:00" },
        { label: "12:00-13:00", start: "12:00" },
        { label: "13:00-14:00", start: "13:00" },
        { label: "14:00-15:00", start: "14:00" },
    ];

    const state = {
        user: null,
        currentPage: PAGES.MAIN,
        recordStep: "date",
        selectedDate: null,
        selectedSlotId: null,
        selectedTimeLabel: null,
        calendar: [],
        myBooking: null,
        adminId: null,
        channelLink: null,
        daySlotsMap: {}, // date -> { label -> { slotId, isAvailable } }
    };

    const el = {
        appShell: document.getElementById("app-shell"),
        subscriptionGate: document.getElementById("subscription-gate"),
        subscribeLink: document.getElementById("subscribe-link"),
        checkSubscriptionBtn: document.getElementById("check-subscription-btn"),

        pageMain: document.getElementById("page-main"),
        pagePrices: document.getElementById("page-prices"),
        pageRecord: document.getElementById("page-record"),
        pagePortfolio: document.getElementById("page-portfolio"),
        pageMe: document.getElementById("page-me"),

        mainPriceBtn: document.getElementById("main-price-btn"),
        mainPortfolioBtn: document.getElementById("main-portfolio-btn"),
        mainMyrecordBtn: document.getElementById("main-myrecord-btn"),
        mainSignupBtn: document.getElementById("main-signup-btn"),

        tabPrices: document.getElementById("tab-prices"),
        tabRecord: document.getElementById("tab-record"),
        tabMain: document.getElementById("tab-main"),
        tabPortfolio: document.getElementById("tab-portfolio"),
        tabMe: document.getElementById("tab-me"),

        // Record page
        recordBackBtn: document.getElementById("record-back-btn"),
        recordTitle: document.getElementById("record-title"),
        recordStepDate: document.getElementById("record-step-date"),
        recordStepTime: document.getElementById("record-step-time"),
        recordStepData: document.getElementById("record-step-data"),

        calendarMonth: document.getElementById("calendar-month"),
        calendarGrid: document.getElementById("calendar-grid"),
        timeButtons: Array.from(document.querySelectorAll(".time-slot-btn")),
        nameInput: document.getElementById("name-input"),
        phoneInput: document.getElementById("phone-input"),
        confirmBookingBtn: document.getElementById("confirm-booking-btn"),

        meBookings: document.getElementById("me-bookings"),

        // Overlays
        toast: document.getElementById("toast"),
        overlay: document.getElementById("overlay"),
        confirmModal: document.getElementById("confirm-modal"),
        confirmTitle: document.getElementById("confirm-title"),
        confirmText: document.getElementById("confirm-text"),
        confirmCancelBtn: document.getElementById("confirm-cancel-btn"),
        confirmOkBtn: document.getElementById("confirm-ok-btn"),
    };

    const api = {
        async fetchJson(path, options = {}) {
            const url = path.startsWith("http") ? path : `/api${path.startsWith("/") ? path : `/${path}`}`;
            const user = state.user;
            const qsSuffix =
                user && (options.method === "GET" || !options.method)
                    ? (url.includes("?") ? "&" : "?") + `user_id=${user.id}&username=${encodeURIComponent(user.username || "")}`
                    : "";
            const finalUrl = url + qsSuffix;
            const headers = {
                "Content-Type": "application/json",
                ...(options.headers || {}),
            };
            const resp = await fetch(finalUrl, { ...options, headers });
            if (!resp.ok) {
                let msg = "Ошибка запроса";
                try {
                    const data = await resp.json();
                    msg = data.detail || msg;
                } catch {
                    //
                }
                throw new Error(msg);
            }
            if (resp.status === 204) return null;
            return resp.json();
        },

        getConfig() {
            return this.fetchJson("/config");
        },

        loadCalendar() {
            return this.fetchJson("/calendar");
        },

        getMyBooking() {
            return this.fetchJson("/my-booking");
        },

        book(slotId, name, phone) {
            return this.fetchJson("/book", {
                method: "POST",
                body: JSON.stringify({ slot_id: slotId, name, phone }),
            });
        },

        cancelBooking(bookingId) {
            return this.fetchJson("/cancel", {
                method: "POST",
            });
        },

        checkSubscription() {
            return this.fetchJson("/check-subscription");
        },
    };

    function showToast(message) {
        if (!el.toast) return;
        el.toast.textContent = message;
        el.toast.classList.add("visible");
        setTimeout(() => {
            el.toast.classList.remove("visible");
        }, 2600);
    }

    function openConfirm({ title, text, onConfirm }) {
        el.confirmTitle.textContent = title;
        el.confirmText.textContent = text;
        el.overlay.classList.add("visible");
        el.confirmModal.classList.add("visible");

        const cleanup = () => {
            el.overlay.classList.remove("visible");
            el.confirmModal.classList.remove("visible");
            el.confirmOkBtn.onclick = null;
            el.confirmCancelBtn.onclick = null;
            el.overlay.onclick = null;
        };

        el.confirmOkBtn.onclick = async () => {
            cleanup();
            await onConfirm?.();
        };
        el.confirmCancelBtn.onclick = cleanup;
        el.overlay.onclick = cleanup;
    }

    function formatDate(dateStr) {
        const [y, m, d] = dateStr.split("-").map(Number);
        return `${String(d).padStart(2, "0")}.${String(m).padStart(2, "0")}.${y}`;
    }

    function formatTimeStr(timeStr) {
        return timeStr.slice(0, 5);
    }

    function setPage(page) {
        state.currentPage = page;

        const map = {
            [PAGES.MAIN]: el.pageMain,
            [PAGES.PRICES]: el.pagePrices,
            [PAGES.RECORD]: el.pageRecord,
            [PAGES.PORTFOLIO]: el.pagePortfolio,
            [PAGES.ME]: el.pageMe,
        };

        Object.values(map).forEach(node => node.classList.remove("page-active"));
        map[page].classList.add("page-active");

        [el.tabPrices, el.tabRecord, el.tabMain, el.tabPortfolio, el.tabMe].forEach(btn =>
            btn.classList.remove("tab-active"),
        );
        if (page === PAGES.MAIN) el.tabMain.classList.add("tab-active");
        if (page === PAGES.PRICES) el.tabPrices.classList.add("tab-active");
        if (page === PAGES.RECORD) el.tabRecord.classList.add("tab-active");
        if (page === PAGES.PORTFOLIO) el.tabPortfolio.classList.add("tab-active");
        if (page === PAGES.ME) el.tabMe.classList.add("tab-active");
    }

    function setRecordStep(step) {
        state.recordStep = step;
        el.recordStepDate.classList.toggle("record-step-active", step === "date");
        el.recordStepTime.classList.toggle("record-step-active", step === "time");
        el.recordStepData.classList.toggle("record-step-active", step === "data");

        if (step === "date") {
            el.recordTitle.textContent = "Recording";
            el.recordBackBtn.classList.add("hidden");
        } else if (step === "time") {
            el.recordTitle.textContent = "Choose a time";
            el.recordBackBtn.classList.remove("hidden");
        } else {
            el.recordTitle.textContent = "Feedback";
            el.recordBackBtn.classList.remove("hidden");
        }

        el.timeButtons.forEach(btn => btn.classList.remove("selected"));
        if (step !== "data") {
            state.selectedSlotId = null;
            state.selectedTimeLabel = null;
        }
    }

    function buildDaySlotsMap() {
        const map = {};
        for (const day of state.calendar) {
            const slotsForDay = {};
            for (const def of SLOT_DEFS) {
                const slot = (day.slots || []).find(s => formatTimeStr(s.time || s.start_time).startsWith(def.start));
                if (slot) {
                    slotsForDay[def.label] = { slotId: slot.id, isAvailable: slot.is_available };
                } else {
                    slotsForDay[def.label] = { slotId: null, isAvailable: false };
                }
            }
            map[day.date] = slotsForDay;
        }
        state.daySlotsMap = map;
    }

    function renderCalendar() {
        const days = state.calendar;
        if (!days.length) return;

        const first = days[0].date;
        const [y, m] = first.split("-").map(Number);
        const monthName = new Date(y, m - 1, 1).toLocaleString("ru-RU", {
            month: "long",
            year: "numeric",
        });
        el.calendarMonth.textContent = monthName;

        el.calendarGrid.innerHTML = "";
        const weekdayOfFirst = new Date(y, m - 1, 1).getDay() || 7;
        for (let i = 1; i < weekdayOfFirst; i++) {
            const placeholder = document.createElement("div");
            el.calendarGrid.appendChild(placeholder);
        }

        days.forEach(d => {
            const node = document.createElement("button");
            node.className = "calendar-day";
            node.textContent = new Date(d.date).getDate();
            node.dataset.date = d.date;

            const dayMap = state.daySlotsMap[d.date] || {};
            const anyAvailable = Object.values(dayMap).some(s => s.isAvailable);
            const anySlots = Object.values(dayMap).some(s => s.slotId !== null);
            const isFull = anySlots && !anyAvailable;

            if (!d.is_open) {
                node.classList.add("disabled");
            } else if (isFull) {
                node.classList.add("full");
            } else if (anyAvailable) {
                node.classList.add("available");
            } else {
                node.classList.add("disabled");
            }

            if (state.selectedDate === d.date) {
                node.classList.add("selected");
            }

            node.addEventListener("click", () => {
                const map = state.daySlotsMap[d.date] || {};
                const hasAvailable = Object.values(map).some(s => s.isAvailable);
                if (!hasAvailable) {
                    showToast("На эту дату время уже занято");
                    return;
                }
                state.selectedDate = d.date;
                renderCalendar();
                prepareTimeButtons();
                setRecordStep("time");
            });
            el.calendarGrid.appendChild(node);
        });
    }

    function prepareTimeButtons() {
        const map = state.daySlotsMap[state.selectedDate] || {};
        el.timeButtons.forEach(btn => {
            const label = btn.dataset.interval;
            const info = map[label];
            btn.classList.remove("full", "selected");
            if (!info || !info.isAvailable) {
                btn.classList.add("full");
            }
        });
    }

    function renderMePage() {
        const container = el.meBookings;
        const data = state.myBooking;
        container.innerHTML = "";

        if (!data || !data.booking) {
            const empty = document.createElement("div");
            empty.className = "me-empty";
            empty.textContent = "У вас пока нет активных записей.";
            container.appendChild(empty);
            return;
        }

        const b = data.booking;
        const item = document.createElement("div");
        item.className = "me-booking-item";

        const meta = document.createElement("div");
        meta.className = "me-booking-meta";
        meta.innerHTML = `Дата: <strong>${formatDate(b.date)}</strong><br>Время: <strong>${formatTimeStr(
            b.time,
        )}</strong>`;

        const cancelBtn = document.createElement("button");
        cancelBtn.className = "glass-btn danger-btn btn-compact";
        cancelBtn.textContent = "Cancel the record";
        cancelBtn.addEventListener("click", () => {
            openConfirm({
                title: "Отменить запись?",
                text: "Слот станет свободным для других клиентов.",
                onConfirm: async () => {
                    try {
                        await api.cancelBooking(b.id);
                        await refreshCalendar();
                        await refreshMyBooking();
                        showToast("Запись отменена");
                    } catch (e) {
                        showToast(e.message || "Ошибка отмены записи");
                    }
                },
            });
        });

        item.appendChild(meta);
        item.appendChild(cancelBtn);
        container.appendChild(item);
    }

    async function refreshCalendar() {
        try {
            const data = await api.loadCalendar();
            state.calendar = data.map(d => ({
                ...d,
                date: d.date,
            }));
            buildDaySlotsMap();
            if (!state.selectedDate && state.calendar.length) {
                state.selectedDate = state.calendar[0].date;
            }
            renderCalendar();
        } catch (e) {
            showToast(e.message || "Не удалось загрузить календарь");
        }
    }

    async function refreshMyBooking() {
        try {
            const data = await api.getMyBooking();
            state.myBooking = data;
            renderMePage();
        } catch (e) {
            showToast(e.message || "Не удалось получить запись");
        }
    }

    async function initSubscriptionGate() {
        try {
            const check = await api.checkSubscription();
            if (check.is_subscribed) {
                el.subscriptionGate.classList.add("hidden");
                el.appShell.classList.remove("hidden");
            } else {
                el.subscriptionGate.classList.remove("hidden");
                el.appShell.classList.add("hidden");
            }
        } catch (e) {
            showToast(e.message || "Ошибка проверки подписки");
        }
    }

    async function init() {
        try {
            state.user = tg?.initDataUnsafe?.user || { id: Math.floor(Math.random() * 1e9) };
            const cfg = await api.getConfig();
            state.adminId = cfg.admin_id;
            state.channelLink = cfg.channel_link;
            el.subscribeLink.href = cfg.channel_link;

            await initSubscriptionGate();
            await refreshCalendar();
            await refreshMyBooking();
        } catch (e) {
            showToast(e.message || "Ошибка инициализации");
        }
    }

    // Navigation bindings
    el.mainPriceBtn.addEventListener("click", () => setPage(PAGES.PRICES));
    el.mainPortfolioBtn.addEventListener("click", () => setPage(PAGES.PORTFOLIO));
    el.mainMyrecordBtn.addEventListener("click", () => setPage(PAGES.ME));
    el.mainSignupBtn.addEventListener("click", () => {
        setPage(PAGES.RECORD);
        setRecordStep("date");
    });

    el.tabPrices.addEventListener("click", () => setPage(PAGES.PRICES));
    el.tabRecord.addEventListener("click", () => {
        setPage(PAGES.RECORD);
        setRecordStep("date");
    });
    el.tabMain.addEventListener("click", () => setPage(PAGES.MAIN));
    el.tabPortfolio.addEventListener("click", () => setPage(PAGES.PORTFOLIO));
    el.tabMe.addEventListener("click", () => setPage(PAGES.ME));

    el.recordBackBtn.addEventListener("click", () => {
        if (state.recordStep === "time") {
            setRecordStep("date");
        } else if (state.recordStep === "data") {
            setRecordStep("time");
        }
    });

    el.checkSubscriptionBtn.addEventListener("click", async () => {
        await initSubscriptionGate();
    });

    // Time buttons
    el.timeButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            const label = btn.dataset.interval;
            const map = state.daySlotsMap[state.selectedDate] || {};
            const info = map[label];
            if (!info || !info.isAvailable) {
                showToast("Этот интервал уже занят");
                return;
            }
            state.selectedSlotId = info.slotId;
            state.selectedTimeLabel = label;
            el.timeButtons.forEach(b => b.classList.remove("selected"));
            btn.classList.add("selected");
            setRecordStep("data");
        });
    });

    el.confirmBookingBtn.addEventListener("click", async () => {
        if (!state.selectedSlotId) {
            showToast("Выберите время");
            return;
        }
        const name = el.nameInput.value.trim();
        const phone = el.phoneInput.value.trim();
        const phoneRegex = /^\+7\d{10}$/;
        if (!name || !phoneRegex.test(phone)) {
            showToast("Укажите имя и телефон в формате +79011111111");
            return;
        }

        openConfirm({
            title: "Подтвердить запись?",
            text: "Слот станет недоступен для других клиентов.",
            onConfirm: async () => {
                try {
                    await api.book(state.selectedSlotId, name, phone);
                    state.selectedSlotId = null;
                    state.selectedTimeLabel = null;
                    el.nameInput.value = "";
                    el.phoneInput.value = "";
                    await refreshCalendar();
                    await refreshMyBooking();
                    setPage(PAGES.MAIN);
                    setRecordStep("date");
                    microAnimateSuccess();
                    showToast("Запись создана");
                } catch (e) {
                    showToast(e.message || "Ошибка создания записи");
                }
            },
        });
    });

    function microAnimateSuccess() {
        if (!tg) return;
        try {
            tg.HapticFeedback?.notificationOccurred("success");
        } catch {
            //
        }
    }

    document.addEventListener("DOMContentLoaded", () => {
        init();
    });
})();

