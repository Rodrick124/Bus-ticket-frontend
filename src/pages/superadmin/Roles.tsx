// What each role may do. Read-only: the backend fixes the permissions of each role, and this page
// copies them from src/constants/permissions.ts.
import { Check, Minus } from 'lucide-react';
import {
  PERMISSIONS, ROLE_PERMISSIONS, ROLES, type Permission,
} from '../../constants/permissions.ts';
import { useI18n } from '../../state/language.tsx';
import { PageHeading, Panel } from '../agency/shared.jsx';

const NAMES = Object.entries(PERMISSIONS) as [keyof typeof PERMISSIONS, Permission][];

export function SuperRoles() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('superAdmin.roles')} />
      <p className="mb-6 max-w-2xl text-ink-soft">{t('superAdmin.rolesIntro')}</p>
      {/* A table on wide screens. Each role's list below it on narrow ones. */}
      <div className="card hidden overflow-x-auto lg:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{t('superAdmin.roles')}</caption>
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="px-4 py-3 font-semibold">{t('superAdmin.permission')}</th>
              {ROLES.map((role) => (
                <th key={role} scope="col" className="px-3 py-3 text-center font-semibold">{t(`role.${role}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {NAMES.map(([name, permission]) => (
              <tr key={permission}>
                <th scope="row" className="px-4 py-2.5 font-normal">{t(`permission.${name}`)}</th>
                {ROLES.map((role) => {
                  const allowed = ROLE_PERMISSIONS[role].includes(permission);
                  const Icon = allowed ? Check : Minus;
                  return (
                    <td key={role} className="px-3 py-2.5 text-center">
                      <Icon
                        size={18}
                        className={`inline ${allowed ? 'text-success' : 'text-control'}`}
                        role="img"
                        aria-label={t(allowed ? 'superAdmin.allowed' : 'superAdmin.notAllowed')}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-6 lg:hidden">
        {ROLES.map((role) => (
          <Panel key={role} title={t(`role.${role}`)}>
            <ul className="grid gap-1.5 p-5">
              {NAMES.filter(([, permission]) => ROLE_PERMISSIONS[role].includes(permission)).map(([name]) => (
                <li key={name} className="flex gap-2">
                  <Check size={18} className="mt-0.5 flex-none text-success" aria-hidden="true" />
                  {t(`permission.${name}`)}
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      </div>
    </>
  );
}
