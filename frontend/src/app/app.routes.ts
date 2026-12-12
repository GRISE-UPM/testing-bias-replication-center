import { Routes } from '@angular/router';
import { authGuard, onlyRolesGuard, roleGuard } from './auth/auth.guard';
import { Experiment } from './experiment/experiment';
import { Landing } from './landing/landing';
import { Login } from './login/login';
import { Join } from './participation/join';
import { Requests } from './participation/requests';
import { Unauthorized } from './unauthorized/unauthorized';

export const routes: Routes = [
  { path: '', component: Landing },
  { path: 'login', component: Login },
  { path: 'experiment', component: Experiment, canActivate: [authGuard] },
  { path: 'join', component: Join, canActivate: [onlyRolesGuard('interested')] },
  { path: 'requests', component: Requests, canActivate: [roleGuard('organizer')] },
  { path: 'unauthorized', component: Unauthorized, canActivate: [authGuard] },
  { path: '**', redirectTo: '' },
];
