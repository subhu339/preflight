import React, { useState, useEffect } from 'react';
import ForgeReconciler, {
  Box, Stack, Inline, Text, Lozenge, Spinner, Button, SectionMessage,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const BAND_APPEARANCE = { READY: 'success', CAUTION: 'moved', NOT_READY: 'removed' };
const BAND_LABEL      = { READY: 'READY',   CAUTION: 'CAUTION', NOT_READY: 'NOT READY' };

function Panel() {
  const [loading, setLoading] = useState(true);
  const [data,    setData]    = useState(null);
  const [error,   setError]   = useState(null);

  function load() {
    setLoading(true);
    setError(null);
    invoke('getReadiness')
      .then(result => {
        if (result && result.error) {
          setError(`${result.error}: ${result.message || ''}`);
        } else {
          setData(result);
        }
        setLoading(false);
      })
      .catch(err => {
        setError(err && err.message ? err.message : String(err));
        setLoading(false);
      });
  }

  useEffect(() => { load(); }, []);

  if (loading) {
    return (
      <Box padding="space.100">
        <Inline space="space.100" alignBlock="center">
          <Spinner size="medium" />
          <Text>Checking readiness…</Text>
        </Inline>
      </Box>
    );
  }

  if (error) {
    return (
      <Box padding="space.100">
        <SectionMessage appearance="error" title="Preflight error">
          <Text>{error}</Text>
        </SectionMessage>
      </Box>
    );
  }

  const appearance = BAND_APPEARANCE[data.verdict] || 'default';
  const label      = BAND_LABEL[data.verdict]      || data.verdict;

  return (
    <Box padding="space.100">
      <Stack space="space.100">

        <Inline space="space.075" alignBlock="center">
          <Lozenge appearance={appearance}>{label}</Lozenge>
          <Text weight="bold">{data.score}/100</Text>
        </Inline>

        {data.reasons && data.reasons.length > 0 && (
          <Stack space="space.050">
            {data.reasons.map((r, i) => (
              <Text key={i}>• {r}</Text>
            ))}
          </Stack>
        )}

        <Stack space="space.025">
          <Text>AC: {data.acFound
            ? `${data.acItemCount} item${data.acItemCount !== 1 ? 's' : ''}${data.vagueItemCount > 0 ? ` (${data.vagueItemCount} vague)` : ''}`
            : 'Not found'}
          </Text>
          <Text>Spec: {data.specCount > 0 ? `${data.specCount} linked` : 'None linked'}</Text>
          {data.blockerCount > 0 && <Text>Blockers: {data.blockerCount} open</Text>}
          {data.unansweredCount > 0 && <Text>Open questions: {data.unansweredCount}</Text>}
          <Text>PRs: {data.prCount}  ·  Decisions: {data.decisionCount}</Text>
        </Stack>

        <Button onClick={load} appearance="subtle" spacing="compact">↻ Refresh</Button>

      </Stack>
    </Box>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <Panel />
  </React.StrictMode>
);
