import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../lib/api';
import type { MemberRow, Paginated, PublishedVersion } from '../types';
import { useDebounced } from '../hooks/useDebounced';
import { SelectField, TextInput } from './ui';

export function MemberPicker({
  value,
  onChange,
  placeholder = 'Select member…',
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search, 300);
  const { data, isLoading } = useQuery({
    queryKey: ['member-picker', debounced],
    queryFn: async () =>
      (
        await api.get<Paginated<MemberRow>>('/members', {
          params: { page: 1, limit: 25, search: debounced || undefined },
        })
      ).data,
  });

  return (
    <div className="space-y-1">
      <TextInput
        placeholder="Search member by name, code or email"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        disabled={disabled}
      />
      <SelectField value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled}>
        <option value="">{isLoading ? 'Loading members…' : placeholder}</option>
        {(data?.data ?? []).map((member) => (
          <option key={member.id} value={member.id}>
            {member.memberCode} · {member.fullName} ({member.status})
          </option>
        ))}
      </SelectField>
    </div>
  );
}

export function PlanVersionPicker({
  value,
  onChange,
  disabled,
  includeAll,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  includeAll?: boolean;
}) {
  const { data } = useQuery({
    queryKey: ['published-versions'],
    queryFn: async () => (await api.get<{ data: PublishedVersion[] }>('/plans/published-versions')).data,
  });

  return (
    <SelectField value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled}>
      <option value="">{includeAll ? 'All plan versions' : 'Select plan version…'}</option>
      {(data?.data ?? []).map((version) => (
        <option key={version.id} value={version.id}>
          {version.planName} · v{version.version} ({version.width}×{version.height})
        </option>
      ))}
    </SelectField>
  );
}
