import React, { FC } from 'react'
import { Outlet, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from 'src/context/AuthContext'
import Layout from 'src/Components/Layout/Layout'
import RouteFallback from 'src/Components/RouteFallback/RouteFallback'

const PrivateRoute: FC = () => {
  const authRes = useAuth()
  const location = useLocation()

  // The header and a spinner, like the loading shell it takes over from.
  if (authRes?.authLoading) {
    return (
      <Layout darkNavLinks={true}>
        <RouteFallback />
      </Layout>
    )
  }

  return authRes?.user ? <Outlet /> : <Navigate to='/login' replace state={{ from: location }} />
}

export default PrivateRoute
