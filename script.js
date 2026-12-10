
// This is the AWS link the website uses to get and save tasks.
const API_URL = "https://nifni9gpbh.execute-api.us-east-1.amazonaws.com/tasks";

// These keep track of the tasks, people, and what page is open.
let tasks = [];
let people = [];
let currentView = "dashboard";
let calendarDate = new Date();

// Just a shorter way to find something in the HTML by its id.
function el(id) { return document.getElementById(id); }

// Changes a date into something like 2026-10-26.
function dateString(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
}

// Adds days to a date. Used for repeating tasks.
function addDays(day, amount) {
    const parts = day.split("-").map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    d.setDate(d.getDate() + amount);
    return dateString(d);
}

// Figures out the next date for daily, weekly, or monthly tasks.
function nextDate(day, repeat) {
    if (repeat === "daily") return addDays(day, 1);
    if (repeat === "weekly") return addDays(day, 7);
    if (repeat === "monthly") {
        const [y, m, d] = day.split("-").map(Number);
        const next = new Date(y, m, 1);
        const last = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
        next.setDate(Math.min(d, last));
        return dateString(next);
    }
    return day;
}

// Gets the saved tasks and people from AWS when the page loads or changes.
async function loadTasks() {
    try {
        const response = await fetch(API_URL);
        if (!response.ok) throw new Error("Could not load tasks");
        const data = await response.json();
        // The people list is saved in the same table, so don't show it as a task.
        tasks = data.filter(item => item.id !== "__task_planner_people__");
        const savedPeople = data.find(item => item.id === "__task_planner_people__");
        const names = [...(savedPeople ? savedPeople.names || [] : []), ...tasks.map(t => t.assignedTo || "")];
        // Makes sure Alex and alex don't count as two people.
        const unique = new Map();
        names.forEach(name => {
            const clean = name.trim();
            if (clean && !unique.has(clean.toLowerCase())) unique.set(clean.toLowerCase(), clean);
        });
        people = [...unique.values()].sort((a, b) => a.localeCompare(b));
        el("message").textContent = "";
        render();
    } catch (error) {
        el("message").textContent = "Could not load tasks. Check your API URL and AWS setup.";
        console.error(error);
    }
}

// Switches between the dashboard, task list, calendar, and people pages.
function setView(view) {
    currentView = view;
    document.querySelector(".hero").classList.toggle("hidden", view !== "dashboard");
    document.querySelectorAll(".view").forEach(section => section.classList.add("hidden"));
    el(view + "View").classList.remove("hidden");
document.querySelectorAll(".nav").forEach(button => button.classList.toggle("active", button.dataset.view === view));
    el("pageTitle").textContent = {dashboard: "Dashboard", list: "All Tasks", calendar: "Calendar", people: "People"}[view];
    render();
}

// Gives back the list of people.
function getPeople() {
    return people;
}

// Fills the dropdowns with the people we have saved.
function updatePeopleFilters() {
    const assigned = el("assignedTo");
    const previous = assigned.value;
    assigned.replaceChildren(new Option("Unassigned", ""));
    people.forEach(name => assigned.add(new Option(name, name)));
    assigned.value = people.includes(previous) ? previous : "";
    for (const id of ["personFilter", "calendarPerson"]) {
        const select = el(id);
        const old = select.value;
        select.replaceChildren();
        const all = document.createElement("option");
        all.value = "all";
        all.textContent = "Everyone";
        select.appendChild(all);
        const unassigned = document.createElement("option");
        unassigned.value = "unassigned";
        unassigned.textContent = "Unassigned";
        select.appendChild(unassigned);
        for (const name of getPeople()) {
            const option = document.createElement("option");
            option.value = name;
            option.textContent = name;
            select.appendChild(option);
        }
        select.value = [...select.options].some(o => o.value === old) ? old : "all";
    }
}

// Checks whether a task belongs in the selected person filter.
function matchesPerson(task, value) {
    if (value === "all") return true;
    if (value === "unassigned") return !task.assignedTo;
    return (task.assignedTo || "").toLowerCase() === value.toLowerCase();
}

// Puts unfinished tasks first, then sorts by due date.
function sortedTasks(list) {
    return [...list].sort((a, b) => (a.completed === b.completed ? 0 : a.completed ? 1 : -1) || (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
}

// Makes the HTML for one task, including its buttons.
function taskRow(task) {
    const row = document.createElement("div");
    row.className = "task-row" + (task.completed ? " task-done" : "");
    const info = document.createElement("div");
    info.className = "task-info";
    const title = document.createElement("div");
    title.className = "task-title";
    title.textContent = task.name;
    const meta = document.createElement("div");
    meta.className = "task-meta";
    const labels = [task.assignedTo ? "👤 " + task.assignedTo : "Unassigned", task.dueDate ? "📅 " + task.dueDate : "No due date"];
    if (task.repeat && task.repeat !== "none") labels.push("↻ " + task.repeat);
    for (const label of labels) {
        const span = document.createElement("span");
        span.textContent = label;
        if (task.dueDate && label.includes(task.dueDate) && !task.completed && task.dueDate < dateString(new Date())) span.className = "overdue";
        meta.appendChild(span);
    }
    info.append(title, meta);
    const actions = document.createElement("div");
    actions.className = "task-actions";
    if (!task.completed) {
        const complete = document.createElement("button");
        complete.className = "complete";
        complete.textContent = "✓ Complete";
        complete.onclick = () => completeTask(task);
        actions.appendChild(complete);
    }
    const remove = document.createElement("button");
    remove.className = "delete";
    remove.textContent = "Delete";
    remove.onclick = () => deleteTask(task.id);
    actions.appendChild(remove);
    row.append(info, actions);
    return row;
}

// Clears and refills a task list on the page.
function fillTaskList(container, list) {
    container.replaceChildren();
    if (!list.length) {
        const empty = document.createElement("p");
        empty.className = "empty";
        empty.textContent = "No tasks to show yet.";
        container.appendChild(empty);
    }
    for (const task of sortedTasks(list)) container.appendChild(taskRow(task));
}

// Updates all the stuff shown on the page after something changes.
function render() {
    renderPeople();
    updatePeopleFilters();
    el("totalCount").textContent = tasks.length;
    el("todoCount").textContent = tasks.filter(t => !t.completed).length;
    el("doneCount").textContent = tasks.filter(t => t.completed).length;
    el("overdueCount").textContent = tasks.filter(t => !t.completed && t.dueDate && t.dueDate < dateString(new Date())).length;
    fillTaskList(el("upcomingTasks"), sortedTasks(tasks.filter(t => !t.completed)).slice(0, 6));
    let visible = tasks.filter(t => matchesPerson(t, el("personFilter").value));
    if (el("statusFilter").value === "open") visible = visible.filter(t => !t.completed);
    if (el("statusFilter").value === "done") visible = visible.filter(t => t.completed);
    fillTaskList(el("allTasks"), visible);
    renderCalendar();
}

// Checks if a task should show up on a certain calendar day.
function taskOccursOn(task, day) {
    if (!task.dueDate || day < task.dueDate) return false;
    if (task.repeat === "daily") return true;
    if (task.repeat === "weekly") {
        const a = task.dueDate.split("-").map(Number);
        const b = day.split("-").map(Number);
        const days = (Date.UTC(b[0], b[1]-1, b[2]) - Date.UTC(a[0], a[1]-1, a[2])) / 86400000;
        return days % 7 === 0;
    }
    if (task.repeat === "monthly") {
        const [y, m, d] = task.dueDate.split("-").map(Number);
        const [yy, mm, dd] = day.split("-").map(Number);
        const last = new Date(yy, mm, 0).getDate();
        return dd === Math.min(d, last);
    }
    return day === task.dueDate;
}

// Builds the calendar for the month we are looking at.
function renderCalendar() {
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();
    el("monthTitle").textContent = calendarDate.toLocaleDateString("en-US", {month: "long", year: "numeric"});
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const grid = el("calendarGrid");
    grid.replaceChildren();
    const count = Math.ceil((firstDay + daysInMonth) / 7) * 7;
    for (let i = 0; i < count; i++) {
        const date = new Date(year, month, i - firstDay + 1);
        const day = dateString(date);
        const box = document.createElement("div");
        box.className = "day" + (date.getMonth() !== month ? " outside" : "") + (day === dateString(new Date()) ? " today" : "");
        const number = document.createElement("div");
        number.className = "day-number";
        number.textContent = date.getDate();
        box.appendChild(number);
        const matches = tasks.filter(t => matchesPerson(t, el("calendarPerson").value) && taskOccursOn(t, day));
        for (const task of matches.slice(0, 3)) {
            const chip = document.createElement("div");
            chip.className = "calendar-task" + (task.completed ? " done" : "");
            chip.textContent = task.name;
            chip.title = task.name + (task.assignedTo ? " • " + task.assignedTo : "");
            box.appendChild(chip);
        }
        if (matches.length > 3) {
            const extra = document.createElement("div");
            extra.className = "hint";
            extra.textContent = "+" + (matches.length - 3) + " more";
            box.appendChild(extra);
        }
        grid.appendChild(box);
    }
}

// Sends changes to AWS. POST adds, PUT completes, DELETE removes.
async function sendTask(method, data) {
    try {
        const response = await fetch(API_URL, {
            method: method,
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify(data)
        });
        if (!response.ok) throw new Error("Request failed: " + response.status);
        await loadTasks();
        return true;
    } catch (error) {
        el("message").textContent = "Could not save your change. Please try again.";
        console.error(error);
        return false;
    }
}

// Takes what was typed in the form and saves a new task.
async function addTask(event) {
    event.preventDefault();
    const name = el("taskName").value.trim();
    const assignedTo = el("assignedTo").value;
    const dueDate = el("dueDate").value;
    const repeat = el("repeat").value;
    if (!name) return;
    if (repeat !== "none" && !dueDate) {
        alert("Please choose a due date for a repeating task.");
        return;
    }
    const saved = await sendTask("POST", {name, assignedTo, dueDate, repeat});
    if (saved) {
        el("taskDialog").close();
        el("taskForm").reset();
    }
}

// Tells AWS to mark the task complete.
async function completeTask(task) {
    // The backend handles scheduling the next occurrence for repeating tasks.
    await sendTask("PUT", {id: task.id});
}

// Asks before deleting a task.
async function deleteTask(id) {
    if (confirm("Delete this task?")) await sendTask("DELETE", {id});
}

// Adds someone to the people dropdown, unless the name is already there.
async function addPerson(event) {
    event.preventDefault();
    const name = el("newPersonName").value.trim();
    if (!name) return;
    if (people.some(p => p.toLowerCase() === name.toLowerCase())) {
        el("message").textContent = "That person is already in the list.";
        return;
    }
    const saved = await sendTask("POST", {action: "addPerson", name: name});
    if (saved) {
        el("newPersonName").value = "";
        el("message").textContent = "Person added.";
    }
}
// Shows the saved people on the People page.
// Deletes a person, but keeps their tasks as Unassigned
async function deletePerson(name) {
    if (!confirm("Delete " + name + "? Their tasks will become Unassigned.")) return;

    const saved = await sendTask("POST", {action: "removePerson", name: name});
    if (saved) el("message").textContent = name + " was deleted.";
}

// Shows people with a delete button next to each name
function renderPeople() {
    const list = el("peopleList");
    list.replaceChildren();
    if (!people.length) {
        list.textContent = "No people yet. Add someone above.";
        return;
    }
    people.forEach(name => {
        const item = document.createElement("div");
        item.className = "person-item";

        const personName = document.createElement("span");
        personName.textContent = name;

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "delete";
        remove.textContent = "Delete";
        remove.onclick = () => deletePerson(name);

        item.append(personName, remove);
        list.appendChild(item);
    });
}
el("personForm").onsubmit = addPerson;

document.querySelectorAll(".nav").forEach(button => button.onclick = () => setView(button.dataset.view));
document.querySelectorAll("[data-go]").forEach(button => button.onclick = () => setView(button.dataset.go));
el("newTaskButton").onclick = () => el("taskDialog").showModal();
el("closeDialog").onclick = () => el("taskDialog").close();
el("cancelTask").onclick = () => el("taskDialog").close();
el("taskForm").onsubmit = addTask;
el("personFilter").onchange = render;
el("statusFilter").onchange = render;
el("calendarPerson").onchange = renderCalendar;
el("prevMonth").onclick = () => {calendarDate.setMonth(calendarDate.getMonth() - 1); renderCalendar();};
el("nextMonth").onclick = () => {calendarDate.setMonth(calendarDate.getMonth() + 1); renderCalendar();};
el("todayButton").onclick = () => {calendarDate = new Date(); renderCalendar();};
loadTasks();
