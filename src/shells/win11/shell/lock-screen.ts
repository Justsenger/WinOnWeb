import { sessionPreferences } from '../../../wow/hal/storage';
import {
  getAccountState,
  resetPasswordWithAnswers,
  subscribeAccount,
  verifyAccountPassword,
  verifySecurityAnswers,
  type PublicAccountState,
} from '../../../wow/kernel/account';
import { UI_ICONS } from './icons';
import type { DesktopContext } from './desktop-context';
import { showWin11Oobe } from './oobe';

export function createLockScreen(context: DesktopContext) {
  const { root } = context;

  const screenEl = root.querySelector<HTMLElement>('[data-lock-screen]');
  const curtainEl = root.querySelector<HTMLElement>('[data-lock-curtain]');
  const signinUserEl = root.querySelector<HTMLElement>('[data-signin-username]');
  const startUserEl = root.querySelector<HTMLElement>('[data-start-username]');
  const formEl = root.querySelector<HTMLElement>('[data-signin-form]');
  const pwdBoxEl = root.querySelector<HTMLElement>('[data-signin-pwd-box]');
  const nopwdBtn = root.querySelector<HTMLButtonElement>('[data-signin-nopwd-btn]');
  const resetBtn = root.querySelector<HTMLButtonElement>('[data-signin-reset-btn]');
  const resetPanelEl = root.querySelector<HTMLElement>('[data-signin-reset-panel]');
  const inputEl = root.querySelector<HTMLInputElement>('[data-signin-input]');
  const submitBtn = root.querySelector<HTMLButtonElement>('[data-signin-submit]');
  const eyeBtn = root.querySelector<HTMLButtonElement>('[data-signin-eye]');
  const errorEl = root.querySelector<HTMLElement>('[data-signin-error]');
  const okBtn = root.querySelector<HTMLButtonElement>('[data-signin-ok]');
  const welcomeEl = root.querySelector<HTMLElement>('[data-signin-welcome]');
  const welcomeTextEl = root.querySelector<HTMLElement>('[data-welcome-text]');
  const imeBtn = root.querySelector<HTMLButtonElement>('[data-signin-ime]');
  const imeBadge = root.querySelector<HTMLElement>('[data-signin-ime-badge]');
  const powerBtn = root.querySelector<HTMLButtonElement>('[data-signin-power]');
  const powerMenu = root.querySelector<HTMLElement>('[data-signin-power-menu]');

  let mode: 'oobe' | 'unlocked' | 'locked' | 'signin' | 'resetting' | 'welcoming' = 'unlocked';
  let timerId: number | null = null;
  let submitting = false;
  let errorShownAt = 0;
  let oobeCtrl: { isOpen: () => boolean } | null = null;
  const SESSION_KEY = 'shell:session-unlocked';

  function syncAccountLabels(account: PublicAccountState) {
    if (signinUserEl) signinUserEl.textContent = account.username;
    if (startUserEl) startUserEl.textContent = account.username;
    const cardUserEl = root.querySelector<HTMLElement>('[data-start-account-name]');
    if (cardUserEl) cardUserEl.textContent = account.username;
    if (pwdBoxEl) pwdBoxEl.hidden = !account.hasPassword;
    if (nopwdBtn) nopwdBtn.hidden = account.hasPassword;
    if (resetBtn) resetBtn.hidden = !(account.hasPassword && account.questions.length === 3);
  }

  syncAccountLabels(getAccountState());
  subscribeAccount(syncAccountLabels);

  const syncUi = () => {
    if (!screenEl) return;
    const account = getAccountState();
    syncAccountLabels(account);
    screenEl.classList.toggle('is-hidden', mode === 'unlocked' || mode === 'oobe');
    screenEl.classList.toggle(
      'is-signin',
      mode === 'signin' || mode === 'resetting' || mode === 'welcoming',
    );
    if (formEl) formEl.hidden = mode !== 'signin';
    if (errorEl) errorEl.hidden = true;
    if (resetPanelEl) resetPanelEl.hidden = mode !== 'resetting';
    if (welcomeEl) welcomeEl.hidden = mode !== 'welcoming';
    if (powerMenu) powerMenu.hidden = true;
  };

  const showError = () => {
    submitting = false;
    errorShownAt = performance.now();
    if (welcomeEl) welcomeEl.hidden = true;
    if (formEl) formEl.hidden = true;
    if (errorEl) errorEl.hidden = false;
    window.setTimeout(() => okBtn?.focus(), 60);
  };

  const resetFromError = () => {
    if (errorEl) errorEl.hidden = true;
    if (formEl) formEl.hidden = false;
    if (inputEl) {
      inputEl.value = '';
      inputEl.classList.remove('is-revealed');
      if (eyeBtn) eyeBtn.hidden = true;
      window.setTimeout(() => inputEl.focus(), 20);
    }
  };

  const showLock = (target: 'locked' | 'signin' = 'locked') => {
    if (timerId) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    submitting = false;
    try {
      sessionPreferences.removeItem(SESSION_KEY);
    } catch {}
    mode = target;
    if (inputEl) {
      inputEl.value = '';
      inputEl.classList.remove('is-revealed');
    }
    if (eyeBtn) eyeBtn.hidden = true;
    if (welcomeTextEl) welcomeTextEl.textContent = '欢迎';
    syncUi();
    if (target === 'signin') {
      const account = getAccountState();
      window.setTimeout(() => (account.hasPassword ? inputEl?.focus() : nopwdBtn?.focus()), 140);
    }
  };

  const unlockSuccess = () => {
    if (timerId) window.clearTimeout(timerId);
    submitting = false;
    mode = 'welcoming';
    if (welcomeTextEl) welcomeTextEl.textContent = '欢迎';
    syncUi();
    timerId = window.setTimeout(() => {
      mode = 'unlocked';
      try {
        sessionPreferences.setItem(SESSION_KEY, '1');
      } catch {}
      syncUi();
      timerId = null;
    }, 1650);
  };

  const restartCycle = () => {
    if (timerId) window.clearTimeout(timerId);
    mode = 'welcoming';
    if (welcomeTextEl) welcomeTextEl.textContent = '正在重启';
    syncUi();
    timerId = window.setTimeout(() => {
      showLock('locked');
    }, 2000);
  };

  function openResetPanel() {
    if (!resetPanelEl) return;
    const account = getAccountState();
    if (account.questions.length !== 3) return;
    mode = 'resetting';

    let verifiedAnswers: string[] = [];

    const makeWin11InputBox = (
      secret: boolean,
      placeholder: string,
      withSubmitArrow: boolean,
      onSubmit: () => void,
    ) => {
      const box = document.createElement('div');
      box.className = 'w11-signin-input-box w11-reset-input-box';
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = secret ? 'w11-signin-input w11-secret-input' : 'w11-signin-input';
      inp.placeholder = placeholder;
      inp.autocomplete = 'off';
      inp.spellcheck = false;
      inp.setAttribute('autocorrect', 'off');
      inp.setAttribute('autocapitalize', 'off');
      inp.setAttribute('data-lpignore', 'true');
      inp.setAttribute('data-1p-ignore', 'true');
      inp.setAttribute('data-bwignore', 'true');
      inp.setAttribute('data-form-type', 'other');
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onSubmit();
        }
      });
      box.append(inp);
      if (withSubmitArrow) {
        const submit = document.createElement('button');
        submit.type = 'button';
        submit.className = 'w11-signin-submit';
        submit.title = '下一步';
        submit.setAttribute('aria-label', '下一步');
        submit.innerHTML = UI_ICONS.forwardArrow;
        submit.addEventListener('click', onSubmit);
        box.append(submit);
      }
      return { box, inp };
    };

    const renderStep1 = (errorText = '') => {
      resetPanelEl.replaceChildren();
      const answerInputs: HTMLInputElement[] = [];

      const submitStep1 = async () => {
        const vals = answerInputs.map((i) => i.value);
        const ok = await verifySecurityAnswers(vals);
        if (!ok) {
          errEl.textContent = '答案不正确。请重试。';
          errEl.hidden = false;
          answerInputs[0]?.focus();
          return;
        }
        verifiedAnswers = vals;
        renderStep2();
      };

      account.questions.forEach((q, idx) => {
        const field = document.createElement('div');
        field.className = 'w11-reset-field';
        const label = document.createElement('div');
        label.className = 'w11-reset-q';
        label.textContent = q;
        const { box, inp } = makeWin11InputBox(false, '输入答案', idx === 2, () => {
          if (idx < 2) {
            answerInputs[idx + 1]?.focus();
          } else {
            void submitStep1();
          }
        });
        answerInputs.push(inp);
        field.append(label, box);
        resetPanelEl.append(field);
      });

      const errEl = document.createElement('div');
      errEl.className = 'w11-reset-err';
      errEl.textContent = errorText;
      errEl.hidden = !errorText;

      const cancelLink = document.createElement('button');
      cancelLink.type = 'button';
      cancelLink.className = 'w11-signin-tip';
      cancelLink.textContent = '取消';
      cancelLink.addEventListener('click', () => {
        mode = 'signin';
        syncUi();
        window.setTimeout(() => inputEl?.focus(), 20);
      });

      resetPanelEl.append(errEl, cancelLink);
      window.setTimeout(() => answerInputs[0]?.focus(), 30);
    };

    const renderStep2 = () => {
      resetPanelEl.replaceChildren();
      let pwd1!: HTMLInputElement;
      let pwd2!: HTMLInputElement;

      const submitStep2 = async () => {
        if (pwd1.value !== pwd2.value) {
          errEl.textContent = '两次输入的密码不匹配。请重试。';
          errEl.hidden = false;
          pwd2.focus();
          return;
        }
        const ok = await resetPasswordWithAnswers(verifiedAnswers, pwd1.value);
        if (!ok) {
          renderStep1('验证状态已失效，请重新回答。');
          return;
        }
        unlockSuccess();
      };

      const field1 = document.createElement('div');
      field1.className = 'w11-reset-field';
      const created1 = makeWin11InputBox(true, '新密码', false, () => pwd2.focus());
      pwd1 = created1.inp;
      field1.append(created1.box);

      const field2 = document.createElement('div');
      field2.className = 'w11-reset-field';
      const created2 = makeWin11InputBox(true, '确认密码', true, () => void submitStep2());
      pwd2 = created2.inp;
      field2.append(created2.box);

      const errEl = document.createElement('div');
      errEl.className = 'w11-reset-err';
      errEl.hidden = true;

      const cancelLink = document.createElement('button');
      cancelLink.type = 'button';
      cancelLink.className = 'w11-signin-tip';
      cancelLink.textContent = '取消';
      cancelLink.addEventListener('click', () => {
        mode = 'signin';
        syncUi();
        window.setTimeout(() => inputEl?.focus(), 20);
      });

      resetPanelEl.append(field1, field2, errEl, cancelLink);
      window.setTimeout(() => pwd1.focus(), 30);
    };

    syncUi();
    renderStep1();
  }

  curtainEl?.addEventListener('click', () => {
    if (mode !== 'locked') return;
    mode = 'signin';
    syncUi();
    const account = getAccountState();
    window.setTimeout(() => (account.hasPassword ? inputEl?.focus() : nopwdBtn?.focus()), 180);
  });

  nopwdBtn?.addEventListener('click', () => {
    if (mode !== 'signin') return;
    unlockSuccess();
  });

  resetBtn?.addEventListener('click', openResetPanel);

  inputEl?.addEventListener('input', () => {
    if (eyeBtn) eyeBtn.hidden = inputEl.value.length === 0;
  });

  eyeBtn?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    inputEl?.classList.add('is-revealed');
  });
  const hidePassword = () => {
    inputEl?.classList.remove('is-revealed');
  };
  eyeBtn?.addEventListener('pointerup', hidePassword);
  eyeBtn?.addEventListener('pointerleave', hidePassword);

  const submitSignIn = async () => {
    if (mode !== 'signin' || submitting) return;
    if (errorEl && !errorEl.hidden) return;
    submitting = true;
    const val = inputEl?.value ?? '';
    const ok = await verifyAccountPassword(val);
    if (mode !== 'signin') {
      submitting = false;
      return;
    }
    if (ok) {
      unlockSuccess();
    } else {
      // Brief native Win11 verification beat (~360ms) before showing the error + 确定 screen;
      // also prevents Enter keyup from accidentally dismissing the newly focused 确定 button.
      if (formEl) formEl.hidden = true;
      if (welcomeTextEl) {
        welcomeTextEl.textContent = '';
        welcomeTextEl.hidden = true;
      }
      if (welcomeEl) welcomeEl.hidden = false;
      timerId = window.setTimeout(() => {
        timerId = null;
        if (welcomeTextEl) {
          welcomeTextEl.hidden = false;
          welcomeTextEl.textContent = '欢迎';
        }
        if (mode === 'signin') {
          showError();
        } else {
          submitting = false;
        }
      }, 360);
    }
  };

  submitBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    void submitSignIn();
  });

  inputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      e.stopPropagation();
      void submitSignIn();
    }
  });

  okBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    resetFromError();
  });

  imeBtn?.addEventListener('click', () => {
    const next = imeBtn.textContent === '英' ? '中' : '英';
    imeBtn.textContent = next;
    if (imeBadge) imeBadge.textContent = next === '英' ? '拼' : '中';
  });

  powerBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (powerMenu) powerMenu.hidden = !powerMenu.hidden;
  });

  powerMenu?.addEventListener('click', (e) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>('[data-login-power]');
    if (!item) return;
    const act = item.dataset.loginPower;
    powerMenu.hidden = true;
    if (act === 'lock' || act === 'sleep') {
      showLock('locked');
    } else if (act === 'restart') {
      restartCycle();
    }
  });

  screenEl?.addEventListener('click', (e) => {
    if (powerMenu && !powerMenu.hidden && !(e.target as HTMLElement).closest('.w11-signin-power-wrap')) {
      powerMenu.hidden = true;
    }
  });

  const params = new URLSearchParams(window.location.search);
  const account = getAccountState();
  if (params.get('desktop') === '1') {
    mode = 'unlocked';
    syncUi();
  } else if (!account.oobeCompleted || params.get('oobe') === '1') {
    mode = 'oobe';
    syncUi();
    oobeCtrl = showWin11Oobe(
      root,
      () => {
        oobeCtrl = null;
        mode = 'unlocked';
        try {
          sessionPreferences.setItem(SESSION_KEY, '1');
        } catch {}
        syncUi();
      },
      {
        getVolume: () => context.store.state.volume,
        setVolume: (vol) => context.store.setVolume(vol),
      },
    );
  } else if (params.get('signin') === '1') {
    showLock('signin');
  } else if (params.get('lock') === '1') {
    showLock('locked');
  } else {
    let alreadyUnlocked = false;
    try {
      alreadyUnlocked = sessionPreferences.getItem(SESSION_KEY) === '1';
    } catch {}
    if (alreadyUnlocked) {
      mode = 'unlocked';
      syncUi();
    } else {
      showLock('locked');
    }
  }

  return {
    isLocked: () => mode !== 'unlocked' || Boolean(oobeCtrl?.isOpen()),
    handleKeyDown: (e: KeyboardEvent) => {
      if (mode === 'oobe') return false;
      if (mode === 'locked') {
        if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') return false;
        e.preventDefault();
        mode = 'signin';
        syncUi();
        const cur = getAccountState();
        window.setTimeout(() => (cur.hasPassword ? inputEl?.focus() : nopwdBtn?.focus()), 180);
        return true;
      }
      if (mode === 'signin') {
        if (errorEl && !errorEl.hidden) {
          if (e.repeat || performance.now() - errorShownAt < 250) {
            e.preventDefault();
            return true;
          }
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
            e.preventDefault();
            resetFromError();
            return true;
          }
          return true;
        }
        if (submitting) {
          e.preventDefault();
          return true;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          showLock('locked');
          return true;
        }
        return true;
      }
      if (mode === 'resetting') {
        if (e.key === 'Escape') {
          e.preventDefault();
          mode = 'signin';
          syncUi();
          return true;
        }
        return false;
      }
      return mode === 'welcoming';
    },
    showLock,
    restartCycle,
  };
}
