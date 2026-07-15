const request = require('supertest');
const app = require('../src/app');
const taskService = require('../src/services/taskService');

describe('/tasks routes', () => {
  beforeEach(() => {
    taskService._reset();
  });

  describe('POST /tasks', () => {
    test('happy path: creates a task and returns 201', async () => {
      const res = await request(app)
        .post('/tasks')
        .send({ title: 'Write tests', priority: 'high' });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ title: 'Write tests', priority: 'high', status: 'todo' });
      expect(res.body.id).toBeDefined();
    });

    test('edge case: missing title returns 400', async () => {
      const res = await request(app).post('/tasks').send({ description: 'no title' });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/title/i);
    });

    test('edge case: whitespace-only title returns 400', async () => {
      const res = await request(app).post('/tasks').send({ title: '   ' });
      expect(res.status).toBe(400);
    });

    test('edge case: invalid status returns 400', async () => {
      const res = await request(app).post('/tasks').send({ title: 'X', status: 'bogus' });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/status/i);
    });

    test('edge case: invalid priority returns 400', async () => {
      const res = await request(app).post('/tasks').send({ title: 'X', priority: 'urgent' });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/priority/i);
    });

    test('edge case: invalid dueDate returns 400', async () => {
      const res = await request(app).post('/tasks').send({ title: 'X', dueDate: 'not-a-date' });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/dueDate/i);
    });
  });

  describe('GET /tasks', () => {
    test('happy path: lists all tasks', async () => {
      await request(app).post('/tasks').send({ title: 'A' });
      await request(app).post('/tasks').send({ title: 'B' });

      const res = await request(app).get('/tasks');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
    });

    test('returns an empty array when there are no tasks', async () => {
      const res = await request(app).get('/tasks');
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });

    test('filters by status', async () => {
      await request(app).post('/tasks').send({ title: 'A', status: 'todo' });
      await request(app).post('/tasks').send({ title: 'B', status: 'done' });

      const res = await request(app).get('/tasks?status=done');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].title).toBe('B');
    });

    test('paginates results: page 1 starts from the first task, not the second', async () => {
      for (let i = 1; i <= 15; i++) {
        await request(app).post('/tasks').send({ title: `Task ${i}` });
      }

      const all = await request(app).get('/tasks');
      const page1 = await request(app).get('/tasks?page=1&limit=10');

      expect(page1.body).toHaveLength(10);
      // Regression check for the page*limit offset bug: page 1 must include
      // the very first created task.
      expect(page1.body[0].id).toBe(all.body[0].id);
    });

    test('paginates results: page 2 continues where page 1 left off', async () => {
      for (let i = 1; i <= 15; i++) {
        await request(app).post('/tasks').send({ title: `Task ${i}` });
      }

      const all = await request(app).get('/tasks');
      const page2 = await request(app).get('/tasks?page=2&limit=10');

      expect(page2.body).toHaveLength(5);
      expect(page2.body[0].id).toBe(all.body[10].id);
    });
  });

  describe('GET /tasks/stats', () => {
    test('happy path: returns counts by status and overdue count', async () => {
      await request(app).post('/tasks').send({ title: 'A', status: 'todo' });
      await request(app)
        .post('/tasks')
        .send({ title: 'B', status: 'in_progress', dueDate: '2020-01-01T00:00:00.000Z' });

      const res = await request(app).get('/tasks/stats');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ todo: 1, in_progress: 1, done: 0, overdue: 1 });
    });

    test('edge case: stats on an empty store are all zero', async () => {
      const res = await request(app).get('/tasks/stats');
      expect(res.body).toEqual({ todo: 0, in_progress: 0, done: 0, overdue: 0 });
    });
  });

  describe('PUT /tasks/:id', () => {
    test('happy path: updates an existing task', async () => {
      const created = await request(app).post('/tasks').send({ title: 'Original' });

      const res = await request(app)
        .put(`/tasks/${created.body.id}`)
        .send({ title: 'Updated' });

      expect(res.status).toBe(200);
      expect(res.body.title).toBe('Updated');
    });

    test('edge case: unknown id returns 404', async () => {
      const res = await request(app).put('/tasks/does-not-exist').send({ title: 'X' });
      expect(res.status).toBe(404);
    });

    test('edge case: invalid body returns 400 before checking existence', async () => {
      const res = await request(app).put('/tasks/does-not-exist').send({ title: '' });
      expect(res.status).toBe(400);
    });
  });

  describe('DELETE /tasks/:id', () => {
    test('happy path: deletes an existing task and returns 204', async () => {
      const created = await request(app).post('/tasks').send({ title: 'Temp' });

      const res = await request(app).delete(`/tasks/${created.body.id}`);
      expect(res.status).toBe(204);

      const getRes = await request(app).get('/tasks');
      expect(getRes.body).toHaveLength(0);
    });

    test('edge case: unknown id returns 404', async () => {
      const res = await request(app).delete('/tasks/does-not-exist');
      expect(res.status).toBe(404);
    });
  });

  describe('PATCH /tasks/:id/complete', () => {
    test('happy path: marks a task as done and stamps completedAt', async () => {
      const created = await request(app).post('/tasks').send({ title: 'Finish me' });

      const res = await request(app).patch(`/tasks/${created.body.id}/complete`);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('done');
      expect(res.body.completedAt).not.toBeNull();
    });

    test('edge case: unknown id returns 404', async () => {
      const res = await request(app).patch('/tasks/does-not-exist/complete');
      expect(res.status).toBe(404);
    });
  });

  describe('PATCH /tasks/:id/assign', () => {
    test('happy path: assigns a task and returns the updated task', async () => {
      const created = await request(app).post('/tasks').send({ title: 'Assign me' });

      const res = await request(app)
        .patch(`/tasks/${created.body.id}/assign`)
        .send({ assignee: 'Alex' });

      expect(res.status).toBe(200);
      expect(res.body.assignee).toBe('Alex');
      expect(res.body.id).toBe(created.body.id);
    });

    test('edge case: unknown id returns 404', async () => {
      const res = await request(app)
        .patch('/tasks/does-not-exist/assign')
        .send({ assignee: 'Alex' });

      expect(res.status).toBe(404);
    });

    test('edge case: empty string assignee returns 400', async () => {
      const created = await request(app).post('/tasks').send({ title: 'X' });

      const res = await request(app)
        .patch(`/tasks/${created.body.id}/assign`)
        .send({ assignee: '   ' });

      expect(res.status).toBe(400);
    });

    test('edge case: missing assignee field returns 400', async () => {
      const created = await request(app).post('/tasks').send({ title: 'X' });

      const res = await request(app).patch(`/tasks/${created.body.id}/assign`).send({});
      expect(res.status).toBe(400);
    });

    test('edge case: non-string assignee returns 400', async () => {
      const created = await request(app).post('/tasks').send({ title: 'X' });

      const res = await request(app)
        .patch(`/tasks/${created.body.id}/assign`)
        .send({ assignee: 123 });

      expect(res.status).toBe(400);
    });

    test('reassigning an already-assigned task overwrites the previous assignee', async () => {
      const created = await request(app).post('/tasks').send({ title: 'X' });
      await request(app).patch(`/tasks/${created.body.id}/assign`).send({ assignee: 'Alex' });

      const res = await request(app)
        .patch(`/tasks/${created.body.id}/assign`)
        .send({ assignee: 'Jordan' });

      expect(res.status).toBe(200);
      expect(res.body.assignee).toBe('Jordan');
    });

    test('trims surrounding whitespace from the assignee name', async () => {
      const created = await request(app).post('/tasks').send({ title: 'X' });

      const res = await request(app)
        .patch(`/tasks/${created.body.id}/assign`)
        .send({ assignee: '  Alex  ' });

      expect(res.body.assignee).toBe('Alex');
    });
  });
});
