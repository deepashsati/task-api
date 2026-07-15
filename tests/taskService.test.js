const taskService = require('../src/services/taskService');

describe('taskService', () => {
  beforeEach(() => {
    taskService._reset();
  });

  describe('create', () => {
    test('creates a task with defaults applied', () => {
      const task = taskService.create({ title: 'Write tests' });

      expect(task).toMatchObject({
        title: 'Write tests',
        description: '',
        status: 'todo',
        priority: 'medium',
        dueDate: null,
        completedAt: null,
        assignee: null,
      });
      expect(task.id).toBeDefined();
      expect(task.createdAt).toBeDefined();
    });

    test('respects fields passed in instead of defaults', () => {
      const task = taskService.create({
        title: 'Ship feature',
        description: 'desc',
        status: 'in_progress',
        priority: 'high',
        dueDate: '2026-01-01T00:00:00.000Z',
      });

      expect(task.status).toBe('in_progress');
      expect(task.priority).toBe('high');
      expect(task.dueDate).toBe('2026-01-01T00:00:00.000Z');
    });

    test('adds the task to the store so it is retrievable', () => {
      const task = taskService.create({ title: 'Findable' });
      expect(taskService.findById(task.id)).toEqual(task);
    });
  });

  describe('getAll', () => {
    test('returns an empty array when there are no tasks', () => {
      expect(taskService.getAll()).toEqual([]);
    });

    test('returns a copy, not a reference to the internal array', () => {
      taskService.create({ title: 'A' });
      const all = taskService.getAll();
      all.push({ id: 'fake' });
      expect(taskService.getAll()).toHaveLength(1);
    });
  });

  describe('findById', () => {
    test('returns the matching task', () => {
      const task = taskService.create({ title: 'Find me' });
      expect(taskService.findById(task.id).title).toBe('Find me');
    });

    test('returns undefined for an unknown id', () => {
      expect(taskService.findById('does-not-exist')).toBeUndefined();
    });
  });

  describe('getByStatus', () => {
    test('returns tasks with an exact status match', () => {
      taskService.create({ title: 'A', status: 'todo' });
      taskService.create({ title: 'B', status: 'done' });

      const result = taskService.getByStatus('done');
      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('B');
    });

    // Bug: getByStatus uses String.includes, so a query for "done" also
    // matches nothing extra here, but a query for "on" incorrectly matches
    // "in_progress"... actually verifies the substring-matching bug directly.
    test('BUG: substring status query incorrectly matches unrelated statuses', () => {
      taskService.create({ title: 'A', status: 'in_progress' });

      // "in_progress" does not contain "on", so this specific example is safe,
      // but querying with a substring of a valid status still succeeds:
      const result = taskService.getByStatus('progress');
      expect(result).toHaveLength(1); // matches via substring, not exact equality
    });
  });

  describe('getPaginated', () => {
    beforeEach(() => {
      for (let i = 1; i <= 25; i++) {
        taskService.create({ title: `Task ${i}` });
      }
    });

    test('page 1 returns the first `limit` tasks (not skipping any)', () => {
      const page1 = taskService.getPaginated(1, 10);
      const all = taskService.getAll();

      expect(page1).toHaveLength(10);
      expect(page1[0].id).toBe(all[0].id);
      expect(page1[9].id).toBe(all[9].id);
    });

    test('page 2 returns the next `limit` tasks', () => {
      const page2 = taskService.getPaginated(2, 10);
      const all = taskService.getAll();

      expect(page2).toHaveLength(10);
      expect(page2[0].id).toBe(all[10].id);
      expect(page2[9].id).toBe(all[19].id);
    });

    test('final partial page returns the remainder', () => {
      const page3 = taskService.getPaginated(3, 10);
      expect(page3).toHaveLength(5);
    });

    test('page beyond available tasks returns an empty array', () => {
      const page99 = taskService.getPaginated(99, 10);
      expect(page99).toEqual([]);
    });
  });

  describe('getStats', () => {
    test('counts tasks by status', () => {
      taskService.create({ title: 'A', status: 'todo' });
      taskService.create({ title: 'B', status: 'todo' });
      taskService.create({ title: 'C', status: 'in_progress' });
      taskService.create({ title: 'D', status: 'done' });

      const stats = taskService.getStats();
      expect(stats.todo).toBe(2);
      expect(stats.in_progress).toBe(1);
      expect(stats.done).toBe(1);
    });

    test('counts overdue tasks (past due date, not done)', () => {
      taskService.create({ title: 'Overdue', dueDate: '2020-01-01T00:00:00.000Z' });
      taskService.create({ title: 'Future', dueDate: '2099-01-01T00:00:00.000Z' });

      expect(taskService.getStats().overdue).toBe(1);
    });

    test('a done task past its due date is not counted as overdue', () => {
      const task = taskService.create({ title: 'Was overdue', dueDate: '2020-01-01T00:00:00.000Z' });
      taskService.completeTask(task.id);

      expect(taskService.getStats().overdue).toBe(0);
    });

    test('tasks with no due date are never overdue', () => {
      taskService.create({ title: 'No due date' });
      expect(taskService.getStats().overdue).toBe(0);
    });
  });

  describe('update', () => {
    test('merges the given fields into the existing task', () => {
      const task = taskService.create({ title: 'Original' });
      const updated = taskService.update(task.id, { title: 'Updated', priority: 'high' });

      expect(updated.title).toBe('Updated');
      expect(updated.priority).toBe('high');
      expect(updated.id).toBe(task.id);
    });

    test('returns null for an unknown id', () => {
      expect(taskService.update('unknown', { title: 'X' })).toBeNull();
    });
  });

  describe('remove', () => {
    test('deletes an existing task and returns true', () => {
      const task = taskService.create({ title: 'Temp' });
      expect(taskService.remove(task.id)).toBe(true);
      expect(taskService.findById(task.id)).toBeUndefined();
    });

    test('returns false for an unknown id', () => {
      expect(taskService.remove('unknown')).toBe(false);
    });
  });

  describe('completeTask', () => {
    test('sets status to done and stamps completedAt', () => {
      const task = taskService.create({ title: 'Finish me' });
      const completed = taskService.completeTask(task.id);

      expect(completed.status).toBe('done');
      expect(completed.completedAt).not.toBeNull();
    });

    test('returns null for an unknown id', () => {
      expect(taskService.completeTask('unknown')).toBeNull();
    });

    // Bug: completeTask hardcodes priority to 'medium', silently discarding
    // whatever priority the task had before completion.
    test('BUG: completing a task overwrites its original priority', () => {
      const task = taskService.create({ title: 'High priority work', priority: 'high' });
      const completed = taskService.completeTask(task.id);

      // Documents current (buggy) behavior: priority is reset instead of preserved.
      expect(completed.priority).toBe('medium');
    });
  });

  describe('assignTask', () => {
    test('sets the assignee on an existing task', () => {
      const task = taskService.create({ title: 'Assign me' });
      const updated = taskService.assignTask(task.id, 'Alex');

      expect(updated.assignee).toBe('Alex');
    });

    test('returns null for an unknown id', () => {
      expect(taskService.assignTask('unknown', 'Alex')).toBeNull();
    });

    test('overwrites an existing assignee (reassignment)', () => {
      const task = taskService.create({ title: 'Reassign me' });
      taskService.assignTask(task.id, 'Alex');
      const updated = taskService.assignTask(task.id, 'Jordan');

      expect(updated.assignee).toBe('Jordan');
    });
  });
});
