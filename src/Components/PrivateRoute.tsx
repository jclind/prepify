import React, { FC } from 'react'
import { Outlet, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from 'src/context/AuthContext'
const PrivateRoute: FC = () => {
  const authRes = useAuth()
  const location = useLocation()

  return authRes?.user ? <Outlet /> : <Navigate to='/login' replace state={{ from: location }} />
}

export default PrivateRoute
