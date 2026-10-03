import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createModels } from '@earendil-works/pi-ai';
import { fauxProvider, fauxAssistantMessage } from '@earendil-works/pi-ai/providers/faux';
import {
  Harness,
  configure,
  createRegistry,
  defineExtension,
  defineTask,
  InboxDoc,
} from '@earendil-works/pi-durable';
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node';
import { openRuntime, context } from '../src/runtime.ts';
import { Fleet, type Result } from '../src/state.ts';

function gate() {
  let release!: () => void;

  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });

  return { promise, release };
}

async function seed(queued: boolean) {
  const directory = await mkdtemp(join(tmpdir(), 'legacy-runtime-'));
  const parentSession = 'legacy';
  const faux = fauxProvider();
  const models = createModels();
  models.setProvider(faux.provider);
  const registry = createRegistry();

  const Runner = defineTask<
    { agentId: string; message: string; mode: 'followUp'; background: boolean },
    { phase: 'deliver' },
    Result
  >({
    name: 'durable-subagents.runner',
    version: 1,
    initial: () => ({ phase: 'deliver' }),
    phases: {
      deliver: async () => {
        throw new Error('Seed must remain paused');
      },
    },
    abort: (_task, runtime, ctx) =>
      runtime.commit(() => ({ status: 'terminal', outcome: { status: 'aborted' } }), ctx),
  });

  registry.install(defineExtension({ name: 'seed', tasks: [Runner] }));
  const key = createHash('sha256').update(parentSession).digest('hex');

  const harness = await Harness.open(
    await openNodeSqliteStorage(join(directory, `${key}.sqlite`)),
    { models, registry },
    context,
  );

  let task;

  try {
    const root = await harness.root(context);
    task = await root.commit(async (tx) => {
      const runner = await tx.createTask(
        Runner,
        { agentId: 'legacy', message: 'A', mode: 'followUp' as const, background: queued },
        { ownership: { kind: 'conversation' }, background: queued },
      );

      const child = await tx.createConversation({ ownership: { kind: 'task', taskId: runner } });

      const configuration = {
        role: 'writer',
        model: { provider: 'faux', modelId: 'faux-1' },
        thinking: 'off',
        instructions: '',
        tools: [],
        cwd: directory,
        project: directory,
        isolation: 'off',
        history: '',
      } as const;

      await configure(tx, child.id, {
        model: configuration.model,
        thinkingLevel: 'off',
        instructions: '',
        cwd: directory,
        tools: [],
      });
      const fleet = await tx.doc(Fleet, root.id);
      fleet.parentSession = parentSession;
      fleet.requests.legacy = runner;
      fleet.agents.legacy = {
        id: 'legacy',
        name: 'legacy',
        description: 'legacy',
        configuration: { ...configuration, tools: [] },
        conversationId: child.id,
        ownerTask: runner,
        tasks: [runner],
        startedAt: Date.now(),
      };

      if (queued) {
        const submission = await tx.createSubmission({
          conversationId: child.id,
          requestId: `agent-input:${runner}`,
          type: 'input',
          status: 'queued',
        });

        (await tx.doc(InboxDoc, child.id)).items.push({
          id: submission.id,
          mode: 'followUp',
          content: 'A',
        });
      }

      return runner;
    }, context);
  } finally {
    await harness.close(context);
  }

  return { directory, parentSession, models, faux, task };
}

test('reopening an already stranded submission cancels it without a new model request', async () => {
  const f = await seed(true);
  let calls = 0;
  f.faux.setResponses([
    () => {
      calls++;

      return fauxAssistantMessage('must not run');
    },
  ]);
  const runtime = await openRuntime(f);

  try {
    assert.equal((await runtime.waitResult(f.task)).status, 'stopped');
    assert.equal(calls, 0);
    assert.equal((await runtime.harness.inspect(context)).submissions.length, 0);
    assert.equal((await runtime.get('legacy')).result?.status, 'stopped');
  } finally {
    await runtime.close();
    await rm(f.directory, { recursive: true, force: true });
  }
});

test('legacy foreground owners return their saved answer while later work remains live', async () => {
  const f = await seed(false);
  const enteredA = gate();
  const heldA = gate();
  const enteredB = gate();
  const heldB = gate();
  f.faux.setResponses([
    async () => {
      enteredA.release();
      await heldA.promise;

      return fauxAssistantMessage('A');
    },
    async () => {
      enteredB.release();
      await heldB.promise;

      return fauxAssistantMessage('B');
    },
  ]);
  const runtime = await openRuntime(f);

  try {
    await enteredA.promise;
    let subscriptions = 0;
    const subscribe = runtime.harness.subscribeCommits.bind(runtime.harness);
    runtime.harness.subscribeCommits = (listener) => {
      subscriptions++;
      const off = subscribe(listener);

      return () => {
        subscriptions--;
        off();
      };
    };

    const controller = new AbortController();
    const cancelled = runtime.waitResult(f.task, controller.signal);
    const rejection = assert.rejects(cancelled, { name: 'AbortError' });
    await delay(5);
    controller.abort();
    await rejection;
    assert.equal(subscriptions, 0);
    const next = await runtime.send({ id: 'legacy', requestId: 'B', message: 'B', followUp: true });

    for (let n = 0; n < 100; n++) {
      if (
        (await runtime.harness.inspect(context)).submissions.some(
          (submission) => submission.status === 'queued',
        )
      )
        break;
      await delay(5);
    }

    const waiting = runtime.waitResult(f.task);
    heldA.release();
    await enteredB.promise;
    assert.deepEqual(await Promise.race([waiting, delay(300).then(() => 'timeout')]), {
      status: 'completed',
      text: 'A',
    });
    assert.equal((await runtime.harness.getTask(f.task, context))?.state.status, 'completing');
    assert.equal(subscriptions, 0);
    heldB.release();
    assert.equal((await runtime.waitResult(next)).text, 'B');
  } finally {
    heldA.release();
    heldB.release();
    await runtime.close();
    await rm(f.directory, { recursive: true, force: true });
  }
});
