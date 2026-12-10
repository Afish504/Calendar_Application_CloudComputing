
// Task Planner
// JavaScript


const API_URL = "https://nifni9gpbh.execute-api.us-east-1.amazonaws.com/tasks"; // this is the API URL where the API gateway points to. This API gateway is what will talk to the Lambda on the backend


const taskInput = document.getElementById("taskInput"); // these all talk to the html document. The html doc has these as identifiers, this allows js to find these using the document.getElementById and it'll store it in taskInput (for this example)
const addButton = document.getElementById("addButton"); // this is the button to add tasks
const taskList = document.getElementById("taskList"); // area where the tasks will appear 
const message = document.getElementById("message"); // this will show error messages & is the area where error messages will occur


// -------------------------------------
// Load all tasks
// -------------------------------------

async function loadTasks() {

    try {

        message.textContent = ""; // will clear any previous error messages

        const response = await fetch(API_URL); //this sends the http request, which will default to the GET method since nothing was specified. It makes sure AWS response before proceeding via the await part

        if (!response.ok) {
            throw new Error("Could not load tasks."); //if it didn't get the http, it thorw an error
        }

        const tasks = await response.json(); // the API will return the request back as json, this will convert it into something Js can use

        displayTasks(tasks);

    } catch (error) {

        console.error(error);

        message.textContent =
            "Unable to load tasks.";

    }
}


// -------------------------------------
// Display tasks on the page
// -------------------------------------

function displayTasks(tasks) { //this function displays the tasks that come back from the DB via the API

    taskList.innerHTML = ""; // clears and rebuilds the current list so the list is current

    tasks.forEach(task => { //for each item listed in the DB, it runs through this loop

        const li = document.createElement("li");

        li.className = "task"; // ccreate3s a new HTML list item


        const taskName = document.createElement("span"); //creates a span

        taskName.textContent = task.name; // puts the actual task name inside the span

        taskName.className = "task-name"; // applies CSS styling to the spann


        if (task.completed) {
            taskName.classList.add("completed"); // this check the DB for the completed value
        }


        const buttons = document.createElement("div");

        buttons.className = "task-buttons";


        // Complete button
        const completeButton =
            document.createElement("button"); //creates button

        completeButton.textContent = "Complete"; //puts the word completeon the button

        completeButton.className =
            "complete-button"; //appliest he CSS styling

        completeButton.onclick = () =>
            completeTask(task.id); //this gives the task an ID when the button is clicked so the DynamoDB can update it in the DB


        // Delete button
        const deleteButton =
            document.createElement("button"); //creaets the delete button

        deleteButton.textContent = "Delete"; //adds steh word delete to it

        deleteButton.className =
            "delete-button"; //css styling

        deleteButton.onclick = () =>
            deleteTask(task.id); // gives the delete button a task ID so the DynamoDB can update it 


        buttons.appendChild(completeButton);
        buttons.appendChild(deleteButton); //these put ubttons inside the button container

        li.appendChild(taskName); // these put the name and the buttons inside of the task
        li.appendChild(buttons);

        taskList.appendChild(li); // puts the completed task eleement onto the website

    });
}


// -------------------------------------
// Add task
// -------------------------------------

async function addTask() { //this  is the function for adding tasks

    const name = taskInput.value.trim(); //this captures what the end user types and trims any spacces before or after

    if (!name) {
        return; // this makes it so they can't add blank tasks
    }

    try {

        const response = await fetch(API_URL, { // this sends a post require to the API gateway with the body containing the text that was just grabbed and converts it to JSON from JS before sending it. 
                                                // the JSON gets sent to the API gateway, which sends it to Lamdba which does PutItem (puts the item in) to the DynamoDB

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                name: name
            })

        });


        if (!response.ok) {
            throw new Error("Could not add task.");
        }


        taskInput.value = ""; // clears the text box

        await loadTasks(); // loads all the tasks again. This is why the new task appears immediately without needing to refresh the whole page every time. After a change is made, the JS reloads the tasks from the backend so the website reflects the current DB data

    } catch (error) {

        console.error(error);

        message.textContent =
            "Unable to add task."; // error catch if tasks fail to add

    }
}


// -------------------------------------
// Complete task
// -------------------------------------

async function completeTask(id) { //this function receives the tasks unique ID then sends PUT to update the existing task

    try {

        const response = await fetch(API_URL, {

            method: "PUT", 

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({ //converts it to JSON so the API can interpret it
                id: id
            })

        });


        if (!response.ok) {
            throw new Error(
                "Could not complete task."
            );
        }


        await loadTasks(); // this reloads everything. This pulls the current info so you don't have to reload the site to see the action happen.

    } catch (error) {

        console.error(error);

        message.textContent =
            "Unable to complete task.";

    }
}


// -------------------------------------
// Delete task
// -------------------------------------

async function deleteTask(id) { // this is the function for deleting tasks, it grabs the API URL, sends the method of delete and converts the js to JSON so Lambda can tell DynamDB to dleete it

    try {

        const response = await fetch(API_URL, {

            method: "DELETE",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                id: id
            })

        });


        if (!response.ok) {
            throw new Error(
                "Could not delete task."
            );
        }


        await loadTasks(); // reloads everything before function is complete, that way if something was deleted, it would show without the need to reload the page.

    } catch (error) {

        console.error(error);

        message.textContent =
            "Unable to delete task.";

    }
}


// -------------------------------------
// Button events
// -------------------------------------

addButton.addEventListener( // this is just a listener that waits for someone to click on add task, then it will run the addtask function
    "click",
    addTask
);


// Let Enter add a task too

taskInput.addEventListener( // this is a listener for text input inside the text box. once the enter key is pressed, it will run the addtask function as well
    "keypress",
    function(event) {

        if (event.key === "Enter") {
            addTask();
        }

    }
);


// -------------------------------------
// Load tasks when page opens
// -------------------------------------

loadTasks(); // This is immediately ran with the script.js loads, it runs the loadTasks function. It will populate the current tasks when the website loads. So the browswer will load
//index.html, then script.js, then loadTasks(), GET /tasks, AWS, then the existing tasks will appear. 