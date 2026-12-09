import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
  },
  {
    path: 'dashboard',
    loadComponent: () =>
      import('./features/info-channel/info-channel.component').then(
        (m) => m.InfoChannelComponent
      ),
  },
  {
    path: 'ride/:parkId/:attractionId',
    loadComponent: () =>
      import('./features/ride-detail/ride-detail.component').then((m) => m.RideDetailComponent),
  },
  { path: '**', redirectTo: '' },
];
