import { Routes } from '@angular/router';
import { authGuard, roleGuard } from './auth/auth.guard';
import { Experiment } from './experiment/experiment';
import { Landing } from './landing/landing';
import { Login } from './login/login';
import { Join } from './participation/join';
import { Profile } from './profile/profile';
import { Requests } from './participation/requests';

export const routes: Routes = [
  { path: '', component: Landing },
  { path: 'login', component: Login },
  { path: 'experiment', component: Experiment, canActivate: [authGuard] },
  { path: 'join', component: Join, canActivate: [authGuard] },
  { path: 'profile', component: Profile, canActivate: [authGuard] },
  { path: 'requests', component: Requests, canActivate: [roleGuard('organizer')] },
  { path: '**', redirectTo: '' },
];
