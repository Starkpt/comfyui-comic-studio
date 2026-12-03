"""Opt-in fix for ComfyUI's built-in LoRA trainer (comfy_extras/nodes_train.py, ComfyUI 0.46).

The trainer computes its loss on the x0 (clean image) prediction. For an eps model like SDXL/NoobAI that equals the
usual noise-prediction loss multiplied by sigma^2, so low-noise steps (which draw the fine detail) get almost no
weight. The LoRA then changes low-noise behaviour unchecked, and the result is a noisy, "fried" texture at any
learning rate. Dividing the error by sigma gives back the standard eps loss (what kohya and others use).

Only active when the server is started with COMIC_TRAIN_EPS_LOSS=1 (the training server on port 8189), so the
normal server is untouched.
"""
import logging
import os
import sys

import torch


def apply():
    if os.environ.get("COMIC_TRAIN_EPS_LOSS") != "1":
        return
    mods = [m for m in list(sys.modules.values())
            if getattr(m, "__file__", "") and m.__file__.replace("\\", "/").endswith("comfy_extras/nodes_train.py")]
    if not mods:
        logging.warning("[ComicBank] COMIC_TRAIN_EPS_LOSS=1 but nodes_train is not loaded; trainer not patched")
        return
    for m in mods:
        cls = m.TrainSampler
        if getattr(cls, "_comic_eps_loss", False):
            continue

        def fwd_bwd(self, model_wrap, batch_sigmas, batch_noise, batch_latent, cond, indicies, extra_args,
                    dataset_size, bwd=True, _m=m):
            ms = model_wrap.inner_model.model_sampling
            xt = ms.noise_scaling(batch_sigmas, batch_noise, batch_latent, False)
            x0 = ms.noise_scaling(torch.zeros_like(batch_sigmas), torch.zeros_like(batch_noise), batch_latent, False)
            model_wrap.conds["positive"] = [cond[i] for i in indicies]
            batch_extra_args = _m.make_batch_extra_option_dict(extra_args, indicies, full_size=dataset_size)
            with torch.autocast(xt.device.type, dtype=self.training_dtype):
                x0_pred = model_wrap(xt.requires_grad_(True), batch_sigmas.requires_grad_(True), **batch_extra_args)
                s = batch_sigmas.detach().float().view(-1, *([1] * (x0.ndim - 1)))
                loss = self.loss_fn(x0_pred.float() / s, x0.float() / s)     # = loss on the predicted noise
            if bwd:
                bwd_loss = loss / self.grad_acc
                if self.grad_scaler is not None:
                    self.grad_scaler.scale(bwd_loss).backward()
                else:
                    bwd_loss.backward()
            return loss

        # Bug 2: bucket mode trains on raw VAE latents. Standard mode scales them (process_latent_in, x0.13025 for
        # SDXL) inside inner_sample, bucket mode skips it, so the LoRA learns ~7.7x too strong latents = fried texture.
        orig_bucket_step = cls._train_step_bucket_mode

        def bucket_step(self, model_wrap, *args, _orig=orig_bucket_step, **kwargs):
            if not getattr(self, "_comic_latents_scaled", False):
                self.bucket_latents = [model_wrap.inner_model.process_latent_in(l) for l in self.bucket_latents]
                self._comic_latents_scaled = True
            return _orig(self, model_wrap, *args, **kwargs)

        cls.fwd_bwd = fwd_bwd
        cls._train_step_bucket_mode = bucket_step
        cls._comic_eps_loss = True
        logging.info("[ComicBank] LoRA trainer patched: eps-weighted loss + bucket-mode latent scaling (COMIC_TRAIN_EPS_LOSS=1)")
