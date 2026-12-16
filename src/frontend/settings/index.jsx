/**
 * Preflight admin settings page — Jira admin panel.
 * Lets site admins configure staleDays, rule toggles, and custom vague words.
 */
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Text, Button, Box, Stack, Inline, Form, FormSection, FormFooter,
  Label, Range, Toggle, Textfield, Spinner, SectionMessage,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const RULE_LABELS = {
  R01: 'R01 – No acceptance criteria',
  R02: 'R02 – Vague acceptance criteria',
  R03: 'R03 – No spec linked',
  R04: 'R04 – Stale spec',
  R05: 'R05 – Open blocker',
  R06: 'R06 – Unassigned',
  R07: 'R07 – No pull request (in progress)',
  R08: 'R08 – Decision drift',
  R09: 'R09 – Unanswered question',
  R10: 'R10 – Scope change after start',
  R11: 'R11 – No description',
};

function SettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const s = await invoke('getSettings');
      setSettings(s);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await invoke('saveSettings', settings);
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      const result = await invoke('resetSettings');
      setSettings(result.settings);
      setSaved(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Box padding="space.200">
        <Inline space="space.100" alignInline="center">
          <Spinner size="medium" />
          <Text>Loading settings…</Text>
        </Inline>
      </Box>
    );
  }

  if (!settings) {
    return (
      <Box padding="space.200">
        <Text color="color.text.danger">Failed to load settings: {error}</Text>
        <Button onClick={load}>Retry</Button>
      </Box>
    );
  }

  return (
    <Box padding="space.200">
      <Stack space="space.200">
        <Text size="large" weight="bold">Preflight Settings</Text>

        {saved && (
          <SectionMessage appearance="success" title="Settings saved" />
        )}
        {error && (
          <SectionMessage appearance="error" title="Error">
            <Text>{error}</Text>
          </SectionMessage>
        )}

        <Form onSubmit={handleSave}>
          <FormSection title="Staleness threshold">
            <Label labelFor="staleDays">
              Stale spec threshold: {settings.staleDays} days
            </Label>
            <Range
              id="staleDays"
              min={1}
              max={90}
              step={1}
              value={settings.staleDays}
              onChange={v => setSettings(s => ({ ...s, staleDays: v }))}
            />
            <Text size="small" color="color.text.subtlest">
              A linked Confluence spec is considered stale if it is older than
              this many days relative to the ticket's last update.
            </Text>
          </FormSection>

          <FormSection title="Rule toggles">
            {Object.entries(RULE_LABELS).map(([id, label]) => (
              <Inline key={id} space="space.100" alignBlock="center">
                <Toggle
                  id={`rule-${id}`}
                  isChecked={settings.rules[id] !== false}
                  onChange={v => setSettings(s => ({
                    ...s,
                    rules: { ...s.rules, [id]: v },
                  }))}
                />
                <Label labelFor={`rule-${id}`}>{label}</Label>
              </Inline>
            ))}
          </FormSection>

          <FormSection title="Custom vague words">
            <Label labelFor="extraVagueWords">
              Extra vague words (comma-separated)
            </Label>
            <Textfield
              id="extraVagueWords"
              value={settings.extraVagueWords.join(', ')}
              onChange={v => setSettings(s => ({
                ...s,
                extraVagueWords: v.split(',').map(w => w.trim()).filter(Boolean),
              }))}
              placeholder="e.g. performant, optimal, enterprise-grade"
            />
            <Text size="small" color="color.text.subtlest">
              Added to the built-in list of vague terms that trigger R02.
            </Text>
          </FormSection>

          <FormSection title="Custom AC heading names">
            <Label labelFor="acHeadingNames">
              Additional AC section headings (comma-separated)
            </Label>
            <Textfield
              id="acHeadingNames"
              value={settings.acHeadingNames.join(', ')}
              onChange={v => setSettings(s => ({
                ...s,
                acHeadingNames: v.split(',').map(w => w.trim()).filter(Boolean),
              }))}
              placeholder="e.g. exit criteria, test cases"
            />
          </FormSection>

          <FormFooter>
            <Inline space="space.100">
              <Button type="submit" appearance="primary" isDisabled={saving}>
                {saving ? 'Saving…' : 'Save settings'}
              </Button>
              <Button appearance="subtle" onClick={handleReset} isDisabled={saving}>
                Reset to defaults
              </Button>
            </Inline>
          </FormFooter>
        </Form>
      </Stack>
    </Box>
  );
}

ForgeReconciler.render(<SettingsPage />);
