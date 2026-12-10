import json
import boto3
import uuid
from datetime import date, timedelta
from calendar import monthrange

table = boto3.resource("dynamodb").Table("Tasks")


def next_due_date(day, repeat):
    current = date.fromisoformat(day)
    if repeat == "daily":
        return (current + timedelta(days=1)).isoformat()
    if repeat == "weekly":
        return (current + timedelta(days=7)).isoformat()
    if repeat == "monthly":
        year = current.year + (current.month // 12)
        month = current.month % 12 + 1
        return date(year, month, min(current.day, monthrange(year, month)[1])).isoformat()
    return day


def reply(status, data):
    return {"statusCode": status, "headers": {"Content-Type": "application/json"}, "body": json.dumps(data, default=lambda v: sorted(v) if isinstance(v, set) else str(v))}


def lambda_handler(event, context):
    method = event.get("requestContext", {}).get("http", {}).get("method") or event.get("httpMethod", "GET")
    try:
        if method == "GET":
            items = []
            response = table.scan()
            items.extend(response.get("Items", []))
            while "LastEvaluatedKey" in response:
                response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
                items.extend(response.get("Items", []))
            return reply(200, items)

        body = event.get("body") or "{}"
        if isinstance(body, str):
            body = json.loads(body)

        if method == "POST" and body.get("action") == "addPerson":
            name = str(body.get("name", "")).strip()
            if not name or len(name) > 80:
                return reply(400, {"message": "Enter a valid name"})
            existing = table.get_item(Key={"id": "__task_planner_people__"}).get("Item", {})
            names = existing.get("names", set())
            if any(n.casefold() == name.casefold() for n in names):
                return reply(409, {"message": "Person already exists"})
            table.update_item(Key={"id": "__task_planner_people__"},
                UpdateExpression="ADD #names :name",
                ExpressionAttributeNames={"#names": "names"},
                ExpressionAttributeValues={":name": {name}})
            return reply(201, {"name": name})

        # Remove a person and keep their tasks as Unassigned
        if method == "POST" and body.get("action") == "removePerson":
            name = str(body.get("name", "")).strip()
            if not name:
                return reply(400, {"message": "Person name is missing"})

            people_id = "__task_planner_people__"
            saved = table.get_item(Key={"id": people_id}).get("Item", {})
            names = saved.get("names", set())
            matching_name = next((n for n in names if n.casefold() == name.casefold()), None)

            if not matching_name:
                return reply(404, {"message": "Person not found"})

            # Find all tasks, even if DynamoDB returns them in pages
            all_tasks = []
            response = table.scan()
            all_tasks.extend(response.get("Items", []))
            while "LastEvaluatedKey" in response:
                response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
                all_tasks.extend(response.get("Items", []))

            # Don't delete tasks, just remove the assignment
            for task in all_tasks:
                if task["id"] == people_id:
                    continue
                assigned = task.get("assignedTo") or ""
                if isinstance(assigned, str) and assigned.casefold() == name.casefold():
                    table.update_item(
                        Key={"id": task["id"]},
                        UpdateExpression="SET assignedTo = :person",
                        ExpressionAttributeValues={":person": ""}
                    )

            # Remove their name from the saved list
            table.update_item(
                Key={"id": people_id},
                UpdateExpression="DELETE #names :name",
                ExpressionAttributeNames={"#names": "names"},
                ExpressionAttributeValues={":name": {matching_name}}
            )
            return reply(200, {"message": "Person deleted"})

        if method == "POST":
            name = str(body.get("name", "")).strip()
            assigned_to = str(body.get("assignedTo", "")).strip()
            due_date = str(body.get("dueDate", "")).strip()
            repeat = body.get("repeat", "none")
            if not name:
                return reply(400, {"message": "Task name is required"})
            if assigned_to:
                response = table.scan()
                all_items = response.get("Items", [])
                while "LastEvaluatedKey" in response:
                    response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
                    all_items.extend(response.get("Items", []))
                saved_names = next((item.get("names", set()) for item in all_items if item["id"] == "__task_planner_people__"), set())
                choices = list(saved_names) + [item.get("assignedTo", "") for item in all_items]
                match = next((n for n in choices if n and n.casefold() == assigned_to.casefold()), None)
                if not match:
                    return reply(400, {"message": "Select a person from the list"})
                assigned_to = match
            if repeat not in ("none", "daily", "weekly", "monthly"):
                return reply(400, {"message": "Invalid repeat setting"})
            if due_date:
                date.fromisoformat(due_date)
            if repeat != "none" and not due_date:
                return reply(400, {"message": "Repeating tasks need a due date"})
            task = {"id": str(uuid.uuid4()), "name": name, "assignedTo": assigned_to,
                    "dueDate": due_date, "repeat": repeat, "completed": False}
            table.put_item(Item=task)
            return reply(201, task)

        task_id = body.get("id")
        if method in ("PUT", "DELETE") and not task_id:
            return reply(400, {"message": "Task ID is required"})

        if method == "PUT":
            result = table.get_item(Key={"id": task_id})
            task = result.get("Item")
            if not task:
                return reply(404, {"message": "Task not found"})
            repeat = task.get("repeat", "none")
            if repeat != "none" and task.get("dueDate"):
                next_date = next_due_date(task["dueDate"], repeat)
                # Keep the same recurring task, but move its due date forward.
                table.update_item(Key={"id": task_id},
                    UpdateExpression="SET dueDate = :date, completed = :done",
                    ExpressionAttributeValues={":date": next_date, ":done": False})
                return reply(200, {"message": "Next occurrence scheduled", "dueDate": next_date})
            table.update_item(Key={"id": task_id},
                UpdateExpression="SET completed = :done",
                ExpressionAttributeValues={":done": True})
            return reply(200, {"message": "Task completed"})

        if method == "DELETE":
            table.delete_item(Key={"id": task_id})
            return reply(200, {"message": "Task deleted"})

        return reply(405, {"message": "Method not allowed"})
    except (ValueError, KeyError, TypeError, json.JSONDecodeError):
        return reply(400, {"message": "Invalid task information"})
    except Exception as error:
        print(error)
        return reply(500, {"message": "Server error"})
