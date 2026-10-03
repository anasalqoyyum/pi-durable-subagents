import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createModels } from '@earendil-works/pi-ai';
import { fauxProvider, fauxAssistantMessage } from '@earendil-works/pi-ai/providers/faux';
import { openRuntime } from '../src/runtime.ts';
import { reportDelivery } from '../src/reports.ts';

for (const failure of ['snapshot', 'send', 'acknowledge'] as const) {
  test(`report delivery retries a transient ${failure} failure without losing or duplicating reports`, async () => {
    const directory = await mkdtemp(join(tmpdir(), 'reports-'));
    const faux = fauxProvider();
    const models = createModels();
    models.setProvider(faux.provider);
    const runtime = await openRuntime({ directory, models, parentSession: 'reports' });
    let delivery: ReturnType<typeof reportDelivery> | undefined;

    try {
      faux.setResponses([fauxAssistantMessage('answer')]);
      await runtime.wait(
        await runtime.start({
          requestId: 'report',
          name: 'report',
          description: 'report',
          message: 'report',
          background: true,
          configuration: {
            role: 'Explore',
            model: { provider: 'faux', modelId: 'faux-1' },
            thinking: 'off',
            instructions: '',
            tools: [],
            cwd: directory,
            project: directory,
            isolation: 'off',
            history: '',
          },
        }),
      );
      const report = Object.values((await runtime.snapshot())!.outbox)[0]!;
      let fail = true;
      const seen = new Set<string>(failure === 'acknowledge' ? [report.id] : []);
      let sends = 0;

      const rejectOnce = () => {
        if (fail) {
          fail = false;
          throw new Error(`transient ${failure}`);
        }
      };

      delivery = reportDelivery(
        {
          ...runtime,
          snapshot: async () => {
            if (failure === 'snapshot') rejectOnce();

            return runtime.snapshot();
          },
          acknowledge: async (id) => {
            if (failure === 'acknowledge') rejectOnce();
            await runtime.acknowledge(id);
          },
        },
        {
          seen: () => seen,
          send: async () => {
            if (failure === 'send') rejectOnce();
            sends++;
          },
        },
      );
      await assert.rejects(delivery.flush(), new RegExp(`transient ${failure}`));
      assert.equal((await runtime.snapshot())!.outbox[report.id]!.state, 'pending');

      if (failure === 'snapshot') {
        let attempts = 0;

        const shutdown = reportDelivery(
          {
            ...runtime,
            snapshot: async () => {
              attempts++;
              throw new Error('shutdown snapshot');
            },
          },
          {
            seen: () => seen,
            send: () => {
              assert.fail('Closed delivery must not send');
            },
          },
        );

        await assert.rejects(shutdown.flush(), /shutdown snapshot/);
        await shutdown.close();
        await shutdown.flush();
        assert.equal(attempts, 1);
        assert.equal((await runtime.snapshot())!.outbox[report.id]!.state, 'pending');
      }

      await delivery.flush();
      await delivery.flush();
      assert.equal(sends, failure === 'acknowledge' ? 0 : 1);
      seen.add(report.id);
      await delivery.settled();
      assert.equal((await runtime.snapshot())!.outbox[report.id]!.state, 'delivered');
      await delivery.close();
      await delivery.flush();
      assert.equal(sends, failure === 'acknowledge' ? 0 : 1);
    } finally {
      await delivery?.close().catch(() => {});
      await runtime.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
}
