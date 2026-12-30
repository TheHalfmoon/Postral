'use client';

import React, { FC, useCallback } from 'react';
import { deleteDialog } from '@postral/react/helpers/delete.dialog';
import { useFetch } from '@postral/helpers/utils/custom.fetch';
import { useVariables } from '@postral/react/helpers/variable.context';
import { setCookie } from '@postral/frontend/components/layout/layout.context';
import { useT } from '@postral/react/translation/get.transation.service.client';
export const LogoutComponent: FC<{ isShort?: boolean }> = ({ isShort }) => {
  const fetch = useFetch();
  const { isGeneral, isSecured } = useVariables();
  const t = useT();

  const logout = useCallback(async () => {
    if (
      await deleteDialog(
        t(
          'are_you_sure_you_want_to_logout',
          'Are you sure you want to logout?'
        ),
        t('yes_logout', 'Yes logout')
      )
    ) {
      if (!isSecured) {
        setCookie('auth', '', -10);
      } else {
        await fetch('/user/logout', {
          method: 'POST',
        });
      }
      window.location.href = '/';
    }
  }, []);
  return (
    <>
      <div className="cursor-pointer" onClick={logout}>
        {isShort ? (
          'Logout'
        ) : (
          <span className="text-red-400">
            {t('logout_from', 'Logout from')}
            {isGeneral ? ' Postral' : ' Postral'}
          </span>
        )}
      </div>
    </>
  );
};
