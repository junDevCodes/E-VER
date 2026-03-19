import { createBrowserRouter, Navigate } from 'react-router-dom'

import { Layout } from '../components/Layout'
import { ProtectedRoute } from '../components/ProtectedRoute'
import { BrandListPage } from '../pages/BrandListPage'
import { DashboardPage } from '../pages/DashboardPage'
import { GarmentCreatePage } from '../pages/GarmentCreatePage'
import { GarmentDetailPage } from '../pages/GarmentDetailPage'
import { GarmentListPage } from '../pages/GarmentListPage'
import { LoginPage } from '../pages/LoginPage'
import { SessionsPage } from '../pages/SessionsPage'
import { UserListPage } from '../pages/UserListPage'

export const appRouter = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/',
    element: (
      <ProtectedRoute>
        <Layout />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: <Navigate replace to="/dashboard" />,
      },
      {
        path: 'dashboard',
        element: <DashboardPage />,
      },
      {
        path: 'garments',
        element: <GarmentListPage />,
      },
      {
        path: 'garments/new',
        element: <GarmentCreatePage />,
      },
      {
        path: 'garments/:id',
        element: <GarmentDetailPage />,
      },
      {
        path: 'sessions',
        element: <SessionsPage />,
      },
      {
        path: 'users',
        element: <UserListPage />,
      },
      {
        path: 'brands',
        element: <BrandListPage />,
      },
    ],
  },
  {
    path: '*',
    element: <Navigate replace to="/dashboard" />,
  },
])
